"""Regression: V4 recovers PERSON labels without grammatical articles."""

import pytest
from app.services.deberta_evidence import (
    explicit_links, augment_mentions, normalize_actor_name,
)


@pytest.mark.parametrize("prefix,role,target", [
    ("The", "Building Auditor", "Public Kiosk"),
    ("The", "Service Coordinator", "Heat Pump Maintenance Queue"),
    ("Its", "Heating Operator", "Web Portal"),
    ("The", "Resident", "Field Tablet App"),
    ("A", "Event Official", "Client Application"),
    ("An", "Event Official", "Client Application"),
])
def test_actor_determiner_is_removed_in_links_and_mentions(prefix, role, target):
    text = f"{prefix} {role} uses {target}."
    links = explicit_links(text)
    assert len(links) == 1
    assert links[0].source == role
    assert links[0].destination == target
    result, recovered_links, _ = augment_mentions(
        text, [(f"{prefix} {role}", "person"), (target, "container")], None,
    )
    assert (role, "person") in result
    assert (f"{prefix} {role}", "person") not in result
    assert recovered_links[0].source == role


def test_non_person_name_with_the_keeps_the_prefix():
    text = "The Data Platform calls Billing API."
    result, links, _ = augment_mentions(
        text, [("The Data Platform", "software_system")], None,
    )
    assert ("The Data Platform", "software_system") in result
    assert links[0].source == "The Data Platform"


def test_actor_without_prefix_is_unchanged():
    assert normalize_actor_name("Receptionists") == "Receptionists"
