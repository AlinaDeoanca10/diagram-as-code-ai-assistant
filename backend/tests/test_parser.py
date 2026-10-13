import pytest

from app.services.parser import RuleBasedArchitectureParser


EXAMPLE = (
    "A hotel booking system allows customers to reserve rooms. "
    "It has a React frontend communicating with a Spring Boot REST API. "
    "The backend stores reservations in PostgreSQL and uses Stripe for processing payments."
)


def test_hotel_description_recognizes_explicit_elements():
    result = RuleBasedArchitectureParser().parse(EXAMPLE)
    names = {e.name for e in result.model.elements}
    assert names == {
        "Hotel Booking System", "Customer", "React Frontend",
        "Spring Boot Backend", "PostgreSQL Database", "Stripe",
    }
    relationships = {(r.source_id, r.destination_id) for r in result.model.relationships}
    assert ("customer", "frontend") in relationships
    assert ("frontend", "backend") in relationships
    assert ("backend", "database") in relationships
    assert ("backend", "stripe") in relationships
    assert next(e for e in result.model.elements if e.id == "backend").parent_id == "system"


def test_unknown_description_does_not_invent_elements():
    result = RuleBasedArchitectureParser().parse("A colorful abstract illustration.")
    assert result.model.elements == []
    assert result.warnings


@pytest.mark.parametrize("description", ["", "   ", "\n\t"])
def test_parser_rejects_empty(description):
    with pytest.raises(ValueError):
        RuleBasedArchitectureParser().parse(description)
