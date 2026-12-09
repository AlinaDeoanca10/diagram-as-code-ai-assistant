"""Regression: V4 should not duplicate container names from initial articles."""

import pytest
from app.services.deberta_evidence import augment_mentions, canonicalize_known_entity


@pytest.mark.parametrize("article_name,bare_name,target", [
    ("The Booking API", "Booking API", "Event Queue"),
    ("The API", "API", "Registry Database"),
])
def test_known_container_is_not_duplicated(article_name, bare_name, target):
    sentence = f"{article_name} calls {target}."
    mentions = [(bare_name, "container"), (target, "container")]
    result, links, _ = augment_mentions(sentence, mentions, None)
    names = [name for name, _ in result]
    assert bare_name in names
    assert article_name not in names
    assert len(links) == 1
    assert (links[0].source, links[0].destination) == (bare_name, target)


def test_aliases_are_deduplicated_in_links():
    text = "The Booking API calls Event Queue. Booking API calls Event Queue."
    mentions = [("Booking API", "container"), ("Event Queue", "container")]
    _, links, _ = augment_mentions(text, mentions, None)
    assert [(l.source, l.destination) for l in links] == [
        ("Booking API", "Event Queue")
    ]


def test_real_proper_name_with_the_is_preserved():
    sentence = "The Weather Company calls Billing API."
    mentions = [("The Weather Company", "external_system"),
                ("Billing API", "container")]
    result, links, _ = augment_mentions(sentence, mentions, None)
    assert ("The Weather Company", "external_system") in result
    assert links[0].source == "The Weather Company"
    assert canonicalize_known_entity("The Weather Company", {"billing api"}) == "The Weather Company"


def test_prefixed_ner_name_merges_with_known_bare_name():
    sentence = "The Booking API calls Event Queue."
    mentions = [("Booking API", "container"),
                ("The Booking API", "container"),
                ("Event Queue", "container")]
    result, links, _ = augment_mentions(sentence, mentions, None)
    assert sum(name.casefold() == "booking api" for name, _ in result) == 1
    assert not any(name.casefold() == "the booking api" for name, _ in result)
    assert links[0].source == "Booking API"
