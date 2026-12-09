"""Regression tests for the five app descriptions; no model weights needed."""

import pytest
from app.models.architecture import ArchitectureElement, ArchitectureRelationship
from app.services.deberta_evidence import (
    explicit_links, introductory_system, augment_mentions, add_evidence_relationships,
)

LIBRARY = (
    "Library Management System is a software system. Librarians use Web Dashboard. "
    "Web Dashboard calls Catalog API. Catalog API stores book information in Books Database. "
    "Catalog API sends overdue notifications through an external Email Service."
)
SHOPPING = (
    "Online Shopping System is a software system. Shoppers use Storefront to place orders. "
    "Storefront sends HTTPS requests to Order API. Order API saves orders in PostgreSQL Database. "
    "Order API calls an external Payment Gateway to process payments."
)
CAMPUS = (
    "Campus Attendance System is a software system. Students use Mobile App to register attendance. "
    "Mobile App calls Attendance API. Attendance API writes attendance records to PostgreSQL Database. "
    "Teachers use Admin Portal to view attendance reports. Admin Portal calls Attendance API. "
    "Attendance API sends notifications through an external Email Provider."
)
FLEET = (
    "Fleet Tracking System is a software system. Dispatchers use Fleet Tracking System to monitor vehicles. "
    "Fleet Tracking System requests location data from an external GPS Provider. "
    "The description does not specify any internal applications, containers, or databases."
)
CLINIC = (
    "Clinic Check-in System is a software system. Receptionists use Check-in Portal to register patients. "
    "Check-in Portal calls Check-in API to process registrations. "
    "The system currently has no database or external payment provider. "
    "A chatbot is planned for the future but has not been implemented."
)

CASES = [
    (LIBRARY, "Library Management System", ["Librarians", "Web Dashboard", "Catalog API", "Books Database", "Email Service"],
     {("Librarians", "Web Dashboard"), ("Web Dashboard", "Catalog API"),
      ("Catalog API", "Books Database"), ("Catalog API", "Email Service")}),
    (SHOPPING, "Online Shopping System", ["Shoppers", "Storefront", "Order API", "PostgreSQL Database", "Payment Gateway"],
     {("Shoppers", "Storefront"), ("Storefront", "Order API"),
      ("Order API", "PostgreSQL Database"), ("Order API", "Payment Gateway")}),
    (CAMPUS, "Campus Attendance System", ["Students", "Mobile App", "Attendance API", "PostgreSQL Database", "Teachers", "Admin Portal", "Email Provider"],
     {("Students", "Mobile App"), ("Mobile App", "Attendance API"),
      ("Attendance API", "PostgreSQL Database"), ("Teachers", "Admin Portal"),
      ("Admin Portal", "Attendance API"), ("Attendance API", "Email Provider")}),
    (FLEET, "Fleet Tracking System", ["Dispatchers", "GPS Provider"],
     {("Dispatchers", "Fleet Tracking System"), ("Fleet Tracking System", "GPS Provider")}),
    (CLINIC, "Clinic Check-in System", ["Receptionists", "Check-in Portal", "Check-in API"],
     {("Receptionists", "Check-in Portal"), ("Check-in Portal", "Check-in API")}),
]

@pytest.mark.parametrize("text,main,expected_names,expected_pairs", CASES)
def test_explicit_c4_evidence(text, main, expected_names, expected_pairs):
    assert introductory_system(text) == main
    links = explicit_links(text)
    assert {(l.source, l.destination) for l in links} == expected_pairs
    mentions = [('in', 'software_system'), ('Check-', 'container'),
                ('Portal', 'container'), ('Service', 'container')]
    result, _, _ = augment_mentions(text, mentions, main)
    names = {name for name, kind in result}
    for name in expected_names:
        assert name in names
    assert 'in' not in names
    assert 'Check-' not in names
    assert 'Portal' not in names
    assert 'Service' not in names
    assert not ({'chatbot', 'database', 'payment provider'} & {n.casefold() for n in names})
    if 'Email Service' in names:
        assert ('Email Service', 'external_system') in result
    if 'GPS Provider' in names:
        assert ('GPS Provider', 'external_system') in result


def test_extra_edge_is_added_only_if_missing():
    links = explicit_links(SHOPPING)
    names = ['Online Shopping System', 'Shoppers', 'Storefront', 'Order API',
             'PostgreSQL Database', 'Payment Gateway']
    elements = [ArchitectureElement(id=f'e{i}', name=name,
                type='software_system' if i == 0 else 'container',
                parent_id=None if i == 0 else 'e0') for i, name in enumerate(names)]
    initial = [ArchitectureRelationship(source_id='e1',destination_id='e2',description='Uses')]
    all_edges, added = add_evidence_relationships(elements,initial,links)
    assert added == 3
    assert len(all_edges) == 4
    assert len({(r.source_id,r.destination_id) for r in all_edges}) == 4
