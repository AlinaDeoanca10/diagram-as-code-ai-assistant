"""Adapter-level regression tests using a fake neural runtime (no model weights)."""

import pytest
from app.services import deberta_parser as module
from app.services.deberta_evidence import introductory_system
from backend.tests.test_deberta_evidence import CASES


class FakePipeline:
    def entities(self, text, tokenizer, model, device, torch):
        if 'Clinic Check-in System' in text:
            return [('in', 'software_system'), ('Check-', 'container'),
                    ('Portal', 'container'), ('Check-in API', 'container'),
                    ('Receptionists', 'person')]
        if 'Library Management System' in text:
            return [('Library Management System', 'software_system'),
                    ('Librarians', 'person'), ('Web Dashboard', 'container'),
                    ('Catalog API', 'container'), ('Books Database', 'container'),
                    ('Service', 'container')]
        return [(introductory_system(text), 'software_system')]

    def clean_mentions(self, mentions, name):
        return mentions

    def add_explicit_actors(self, text, mentions):
        return mentions

    def make_elements(self, mentions, project_name, text):
        system = project_name or next((name for name, kind in mentions if kind == 'software_system'), None)
        assert system
        records = [dict(id='system', name=system, type='software_system',
                        description='Main system', parent_id=None, technology=None)]
        seen = {system.casefold()}
        for name, kind in mentions:
            if name.casefold() in seen:
                continue
            seen.add(name.casefold())
            records.append(dict(id=f'e{len(records)}', name=name, type=kind,
                                description='Test', technology=None,
                                parent_id='system' if kind == 'container' else None))
        return system, records

    def relation_predictions(self, text, raw_elements, *args):
        return [], {'accepted_by_explicit_rule': 0}


@pytest.mark.parametrize('text,main,expected_names,expected_pairs', CASES)
def test_v4_adapter_end_to_end_without_checkpoints(monkeypatch,text,main,expected_names,expected_pairs):
    monkeypatch.setattr(module, '_load_runtime', lambda model_root: (
        FakePipeline(), None, None, None, None, None, None, .828218,
    ))
    parser = module.DebertaArchitectureParser()
    result = parser.parse(text)
    model = result.model
    assert model.project_name == main
    elements = {e.name: e for e in model.elements}
    assert len(elements) == len(expected_names) + 1
    assert set(elements) == set(expected_names) | {main}
    assert model.elements[0].name == main
    by_id = {e.id: e.name for e in model.elements}
    got = {(by_id[r.source_id],by_id[r.destination_id]) for r in model.relationships}
    assert got == expected_pairs
    assert result.metadata['provider'] != 'rules'
    assert 'V4' in ' '.join(result.warnings)
    for name in ('Email Service', 'Email Provider', 'Payment Gateway', 'GPS Provider'):
        if name in elements:
            assert elements[name].type.value == 'external_system'
    if main == 'Clinic Check-in System':
        assert not (set(elements) & {'in', 'Check-', 'Portal', 'chatbot', 'database'})
