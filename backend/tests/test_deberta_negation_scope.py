"""Regresie: V4 nu trebuie sa confunde orice "not" cu o negare a entitatii."""
from app.services.deberta_evidence import augment_mentions, entity_is_explicitly_absent


def test_system_is_not_dropped_by_unrelated_negation():
    text = "The heating-fault tool District Heating Tickets does not let the user interface bypass its gateway."
    assert not entity_is_explicitly_absent(text, "District Heating Tickets")
    found, _, _ = augment_mentions(text, [("District Heating Tickets", "software_system")], None)
    assert ("District Heating Tickets", "software_system") in found


def test_named_system_survives_negative_contrast():
    text = "Those parts implement Community Solar Credits, not the utility registry or notification provider."
    assert not entity_is_explicitly_absent(text, "Community Solar Credits")
    found, _, _ = augment_mentions(text, [("Community Solar Credits", "software_system")], None)
    assert ("Community Solar Credits", "software_system") in found


def test_actual_absence_is_still_filtered():
    text = ("The system has no database or external payment provider. "
            "A Chatbot is planned for the future but has not been implemented.")
    assert entity_is_explicitly_absent(text.split('.')[0], "database")
    assert entity_is_explicitly_absent(text.split('.')[0], "payment provider")
    assert entity_is_explicitly_absent(text.split('.')[1], "Chatbot")
    mentions = [("database", "container"), ("payment provider", "external_system"),
                ("Chatbot", "container")]
    kept, _, _ = augment_mentions(text, mentions, "Clinic Check-in System")
    names = {name.casefold() for name, _ in kept}
    assert not {"database", "payment provider", "chatbot"} & names
