"""Shared fixtures. Each test gets a fresh app and an empty score store."""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from fincore_analytics import create_app


@pytest.fixture()
def client() -> Iterator[TestClient]:
    with TestClient(create_app()) as test_client:
        yield test_client
