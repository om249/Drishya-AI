from test_workflows import environment, pg_engine, user
from test_institution_registration import registration


def test_academic_group_tenant_boundaries_and_archive(environment):
    client, _ = environment
    _, first = user(environment, "admin-one@example.com")
    _, second = user(environment, "admin-two@example.com")
    organizations = [
        client.post("/api/college/registration", json=registration(name, email), headers=headers).json()
        for name, email, headers in (
            ("First College", "admin-one@example.com", first),
            ("Second College", "admin-two@example.com", second),
        )
    ]
    root, other = [f'/api/college/{item["id"]}/academic-groups' for item in organizations]
    result = client.post(root, headers=first, json={"name": "Engineering", "kind": "department"})
    assert result.status_code == 201, result.text
    department = result.json()
    assert client.get(root, headers=second).status_code == 404
    assert client.post(root, headers=first, json={"name": "ENGINEERING", "kind": "department"}).status_code == 409
    program = {"name": "Data Science", "kind": "program", "parent_id": department["id"]}
    assert client.post(other, headers=second, json=program).status_code == 404
    assert client.post(root, headers=first, json={**program, "kind": "division"}).status_code == 422
    created = client.post(root, headers=first, json=program)
    assert created.status_code == 201, created.text
    department_path = root + "/" + str(department["id"])
    program_path = root + "/" + str(created.json()["id"])
    archive_department = {"name": "Engineering", "archived": True}
    archive_program = {"name": "Data Science", "archived": True, "graduation_year": 2028}
    assert client.put(department_path, headers=first, json=archive_department).status_code == 409
    assert client.put(program_path, headers=first, json=archive_program).status_code == 200
    assert client.put(department_path, headers=first, json=archive_department).status_code == 200
    assert client.put(program_path, headers=first, json={**archive_program, "archived": False}).status_code == 409
    assert client.put(department_path, headers=first, json={**archive_department, "archived": False}).status_code == 200
    restored = client.put(program_path, headers=first, json={**archive_program, "archived": False, "name": "Analytics"})
    assert restored.status_code == 200 and restored.json()["graduation_year"] == 2028
    assert client.get(other, headers=second).json() == []
