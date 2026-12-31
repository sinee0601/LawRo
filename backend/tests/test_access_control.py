"""
접근 권한 회귀 테스트.

사용자 데이터 API 는 로그인을 요구하고, 요청에 적힌 user_id 가 아니라 토큰의 uid 로만
주인을 판별해야 한다. Firebase 토큰 검증과 Firestore 는 가짜로 바꿔 외부 호출이 없다.
"""

import io
import uuid

import pytest

pytest.importorskip("app.main", reason="런타임 의존성 미설치")

from fastapi.testclient import TestClient  # noqa: E402
from firebase_admin import auth as firebase_auth  # noqa: E402

from app import database, dependencies  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import auth as auth_router  # noqa: E402
from app.routers import chat as chat_router  # noqa: E402
from app.routers import contract as contract_router  # noqa: E402
from app.routers import support_center as support_router  # noqa: E402
from app.routers import worktime as worktime_router  # noqa: E402
from app.services.chat_service import ChatService, SessionData  # noqa: E402
from app.services.worktime_service import WorkTimeService  # noqa: E402
from app.utils.local_storage import LocalStorage  # noqa: E402

ALICE = {"Authorization": "Bearer alice"}
BOB = {"Authorization": "Bearer bob"}
EXPIRED = {"Authorization": "Bearer expired"}


class FakeDoc:
    def __init__(self, store, doc_id):
        self.store, self.id = store, doc_id

    @property
    def exists(self):
        return self.id in self.store

    def get(self):
        return self

    def to_dict(self):
        return dict(self.store[self.id])

    def set(self, data):
        self.store[self.id] = data

    def delete(self):
        self.store.pop(self.id, None)


class FakeQuery:
    def __init__(self, store, conditions=()):
        self.store, self.conditions = store, conditions

    def document(self, doc_id=None):
        return FakeDoc(self.store, doc_id or uuid.uuid4().hex)

    def where(self, field, _op, value):
        return FakeQuery(self.store, (*self.conditions, (field, value)))

    def limit(self, _n):
        return self

    def stream(self):
        return [
            FakeDoc(self.store, doc_id)
            for doc_id, data in list(self.store.items())
            if all(data.get(field) == value for field, value in self.conditions)
        ]


class FakeFirebase:
    def __init__(self):
        self.data = {}
        self.db = self

    def collection(self, name):
        return FakeQuery(self.data.setdefault(name, {}))

    def is_initialized(self):
        return True


@pytest.fixture
def firebase(monkeypatch):
    fake = FakeFirebase()

    def verify(token):
        if token == "expired":
            raise firebase_auth.ExpiredIdTokenError("expired", None)
        return {"uid": token}

    monkeypatch.setattr(firebase_auth, "verify_id_token", verify)
    monkeypatch.setattr(dependencies, "get_firebase", lambda: fake)
    monkeypatch.setattr(database, "get_firebase", lambda: fake)
    return fake


@pytest.fixture
def client(firebase):
    # with 문을 쓰지 않아 lifespan(외부 서비스 초기화)은 돌지 않는다
    return TestClient(app)


# --- 로그인 필수 --------------------------------------------------------

PROTECTED = [
    ("POST", "/contract/api/upload"),
    ("POST", "/contract/api/analyze-with-chatbot"),
    ("GET", "/contract/api/analysis-history/alice"),
    ("DELETE", "/contract/api/analysis/a1"),
    ("POST", "/worktime/workplace"),
    ("GET", "/worktime/workplace"),
    ("DELETE", "/worktime/workplace"),
    ("POST", "/worktime/location-status"),
    ("POST", "/worktime/records"),
    ("GET", "/worktime/records"),
    ("DELETE", "/worktime/records/r1"),
    ("GET", "/worktime/summary?start_date=2026-01-01&end_date=2026-01-31"),
    ("POST", "/chat/send"),
    ("GET", "/chat/history/session-1"),
    ("DELETE", "/chat/history/session-1"),
    ("POST", "/support/api/centers"),
]


@pytest.mark.parametrize("headers", [{}, EXPIRED], ids=["no-token", "expired"])
@pytest.mark.parametrize(("method", "path"), PROTECTED)
def test_user_data_requires_login(client, method, path, headers):
    """만료된 토큰을 비로그인으로 취급하면 기록이 공용 계정에 저장된다. 반드시 401 이어야 한다."""
    assert client.request(method, path, headers=headers).status_code == 401


# --- 계약서 -------------------------------------------------------------


def test_history_is_limited_to_owner(client, firebase):
    firebase.data["contract_analysis"] = {"a1": {"user_id": "alice"}, "b1": {"user_id": "bob"}}

    own = client.get("/contract/api/analysis-history/alice", headers=ALICE)
    assert [a["id"] for a in own.json()["analyses"]] == ["a1"]
    assert client.get("/contract/api/analysis-history/alice", headers=BOB).status_code == 403


def test_only_owner_can_delete_analysis(client, firebase):
    store = firebase.data["contract_analysis"] = {"a1": {"user_id": "alice"}}

    assert client.delete("/contract/api/analysis/a1", headers=BOB).status_code == 404
    assert "a1" in store
    assert client.delete("/contract/api/analysis/a1", headers=ALICE).status_code == 200
    assert not store


def test_upload_and_analyze_use_token_uid(client, monkeypatch):
    calls = []

    class Service:
        def upload_contract_files(self, files, user_id, language):
            calls.append(("upload", user_id))
            return "c1", [], []

        async def analyze_contract_with_chatbot(self, user_id, contract_id, **_):
            calls.append(("analyze", user_id, contract_id))
            return {"message": "ok", "structured_result": {}, "data_source": "fresh_ocr"}

    monkeypatch.setattr(contract_router, "get_contract_service", Service)
    contract_id = str(uuid.uuid4())

    # 예전 화면이 user_id 를 계속 보내도 동작하되 값은 무시한다
    up = client.post(
        "/contract/api/upload", headers=BOB, data={"user_id": "alice"}, files={"files": ("a.jpg", b"x", "image/jpeg")}
    )
    an = client.post(
        "/contract/api/analyze-with-chatbot", headers=BOB, json={"user_id": "alice", "contract_id": contract_id}
    )
    assert (up.status_code, an.status_code) == (200, 200)
    assert calls == [("upload", "bob"), ("analyze", "bob", contract_id)]


def test_contract_id_cannot_be_a_path(client):
    body = {"contract_id": "../../user_alice/contracts/c1"}
    assert client.post("/contract/api/analyze-with-chatbot", headers=BOB, json=body).status_code == 422


def test_uploaded_extension_cannot_escape_directory(tmp_path):
    class Upload:
        filename = "a./../../../evil"
        content_type = "image/jpeg"
        file = io.BytesIO(b"x")

    relative = LocalStorage(str(tmp_path)).upload_file(Upload(), "alice", "c1")
    assert relative.startswith("user_alice/contracts/c1/contract_")


# --- 근무기록 -----------------------------------------------------------


def test_only_owner_can_delete_work_record(client, firebase, monkeypatch):
    service = WorkTimeService.__new__(WorkTimeService)
    service.db, service.use_firestore = firebase, True
    monkeypatch.setattr(worktime_router, "get_worktime_service", lambda: service)
    store = firebase.data["work_records"] = {"r1": {"user_id": "alice"}}

    assert client.delete("/worktime/records/r1", headers=BOB).status_code == 404
    assert "r1" in store
    assert client.delete("/worktime/records/r1", headers=ALICE).status_code == 200
    assert not store


# --- 채팅 ---------------------------------------------------------------


@pytest.fixture
def chat_service(monkeypatch):
    import threading

    service = ChatService.__new__(ChatService)
    service._session_lock = threading.RLock()
    service._sessions = {"session-1": SessionData("session-1", user_id="alice")}
    service.use_firestore = False
    monkeypatch.setattr(chat_router, "get_chat_service", lambda: service)
    return service


def test_only_owner_can_use_chat_session(client, chat_service):
    send = {"session_id": "session-1", "message": "안녕"}
    assert client.get("/chat/history/session-1", headers=BOB).status_code == 404
    assert client.delete("/chat/history/session-1", headers=BOB).status_code == 404
    assert client.post("/chat/send", headers=BOB, json=send).status_code == 404
    batch = {"session_id": "session-1", "messages": [{"message": "안녕"}]}
    assert client.post("/chat/batch", headers=BOB, json=batch).status_code == 404
    assert "session-1" in chat_service._sessions

    assert client.get("/chat/history/session-1", headers=ALICE).status_code == 200
    assert client.delete("/chat/history/session-1", headers=ALICE).status_code == 200


# --- 관리자 -------------------------------------------------------------


@pytest.mark.parametrize(("admins", "status"), [("", 403), ("alice", 403), ("alice, bob", 201)])
def test_only_admin_can_add_support_center(client, monkeypatch, admins, status):
    class Service:
        async def add_center(self, center):
            return center.id

    monkeypatch.setattr(support_router, "get_support_center_service", Service)
    monkeypatch.setattr(dependencies.settings, "ADMIN_UIDS", admins)
    center = {
        "id": "c1", "name": "센터", "type": "labor_office", "address": "서울", "phone": "1350",
        "location": {"latitude": 37.5, "longitude": 127.0}, "hours": {"weekday": "09:00-18:00"},
    }
    response = client.post("/support/api/centers", headers=BOB, json=center)
    assert response.status_code == status, response.text


# --- 토큰 갱신 ----------------------------------------------------------


class FakeResponse:
    def __init__(self, status_code, body):
        self.status_code, self._body = status_code, body

    def json(self):
        return self._body


def test_refresh_returns_new_tokens(client, monkeypatch):
    body = {"id_token": "new", "refresh_token": "r2", "expires_in": "3600", "user_id": "alice"}
    monkeypatch.setattr(auth_router.requests, "post", lambda *a, **k: FakeResponse(200, body))
    response = client.post("/auth/refresh", json={"refresh_token": "r1"})
    assert response.json() == {"id_token": "new", "refresh_token": "r2", "expires_in": 3600}


@pytest.mark.parametrize(
    ("message", "status"),
    [("TOKEN_EXPIRED", 401), ("INVALID_REFRESH_TOKEN", 401), ("API key not valid", 503), ("QUOTA_EXCEEDED", 503)],
)
def test_refresh_logs_out_only_when_token_is_dead(client, monkeypatch, message, status):
    monkeypatch.setattr(
        auth_router.requests, "post", lambda *a, **k: FakeResponse(400, {"error": {"message": message}})
    )
    assert client.post("/auth/refresh", json={"refresh_token": "r1"}).status_code == status


def test_refresh_reports_outage_as_503(client, monkeypatch):
    def fail(*_args, **_kwargs):
        raise auth_router.requests.ConnectionError("down")

    monkeypatch.setattr(auth_router.requests, "post", fail)
    assert client.post("/auth/refresh", json={"refresh_token": "r1"}).status_code == 503


def test_change_password_checks_own_account(client, firebase, monkeypatch):
    """다른 계정의 이메일·비밀번호로 확인을 통과해 내 비밀번호를 바꿀 수 없어야 한다."""
    changed = []
    monkeypatch.setattr(auth_router.requests, "post", lambda *a, **k: FakeResponse(200, {"localId": "bob"}))
    monkeypatch.setattr(auth_router.auth, "update_user", lambda uid, **_: changed.append(uid))
    monkeypatch.setitem(app.dependency_overrides, dependencies.get_firestore_db, lambda: firebase)
    body = {"email": "bob@example.com", "current_password": "bobs-old-pw", "new_password": "brand-new-pw"}

    assert client.post("/auth/change-password", headers=ALICE, json=body).status_code == 401
    assert changed == []
    assert client.post("/auth/change-password", headers=BOB, json=body).status_code == 200
    assert changed == ["bob"]
