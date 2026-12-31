"""
Common Dependencies
Shared dependencies for authentication, database access, etc.
"""

import logging
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from firebase_admin import auth

from .config import settings
from .database import get_db, get_firebase

logger = logging.getLogger(__name__)

# Security scheme
# auto_error=False: 토큰이 없을 때도 프론트가 처리하는 401 로 통일한다 (get_current_user 에서 직접 응답)
security = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)
) -> dict:
    """
    Verify Firebase ID token and return user information

    Args:
        credentials: Bearer token from request header

    Returns:
        User information from Firebase token

    Raises:
        HTTPException: If token is invalid or expired
    """
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated"
        )

    try:
        # Get token from Authorization header
        token = credentials.credentials

        # Verify Firebase ID token
        firebase = get_firebase()
        if not firebase.is_initialized():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Firebase authentication is not available"
            )

        decoded_token = auth.verify_id_token(token)

        # Extract user information
        user_info = {
            "uid": decoded_token["uid"],
            "email": decoded_token.get("email"),
            "email_verified": decoded_token.get("email_verified", False),
            "name": decoded_token.get("name"),
            "picture": decoded_token.get("picture"),
            "provider": decoded_token.get("firebase", {}).get("sign_in_provider"),
        }

        return user_info

    # Expired/Revoked 는 InvalidIdTokenError 의 하위 클래스라 먼저 잡아야 한다
    except auth.ExpiredIdTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired"
        )
    except auth.RevokedIdTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has been revoked"
        )
    except auth.InvalidIdTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token"
        )
    except auth.CertificateFetchError as e:
        # 구글 공개키를 못 받은 일시 장애. 401 이면 프론트가 로그아웃시키므로 503 으로 구분한다
        logger.error(f"Failed to fetch token certificates: {e}")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is temporarily unavailable"
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error verifying token: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials"
        )


def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    """
    관리자만 통과시킨다. 관리자는 ADMIN_UIDS 설정에 적힌 Firebase uid 다.

    이메일은 가입 때 소유 확인을 하지 않으므로 관리자 판별에 쓰지 않는다.
    ADMIN_UIDS 가 비어 있으면 아무도 통과하지 못한다.
    """
    admin_uids = {uid.strip() for uid in settings.ADMIN_UIDS.split(",") if uid.strip()}
    if current_user["uid"] not in admin_uids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="관리자만 사용할 수 있습니다."
        )
    return current_user


def get_firestore_db():
    """Dependency for Firestore database access"""
    logger.info("get_firestore_db() called")
    try:
        db = get_db()
        logger.info("Firestore database retrieved successfully")
        return db
    except Exception as e:
        logger.error(f"Failed to get Firestore database: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Firestore connection failed: {str(e)}"
        )
