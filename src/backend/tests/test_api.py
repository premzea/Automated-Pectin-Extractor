import pytest
from fastapi.testclient import TestClient
import sys
import os

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from main import app

client = TestClient(app)

def test_reactor_data_yield_prediction():
    payload = {
        "pH": 2.2,
        "T": 85.0,
        "ET": 120.0,
        "LSR": 15.0,
        "C_citric": 0.05,
        "d50_um": 300.0
    }
    
    response = client.post("/api/reactor-data", json=payload)
    assert response.status_code == 200
    
    data = response.json()
    assert "predicted_yield" in data
    assert 0.0 <= data["predicted_yield"] <= 100.0
