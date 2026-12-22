import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

export const MIGRATION_1 = `revision = "0001"
def upgrade():
    op.execute("""
    CREATE TABLE users (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      google_sub text NOT NULL UNIQUE,
      email text NOT NULL
    );
    CREATE TABLE progress (
      user_id bigint PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      version integer NOT NULL DEFAULT 1,
      data jsonb NOT NULL,
      CONSTRAINT data_size CHECK (pg_column_size(data) < 65536)
    );
    """)
`;

export const FILES = {
  'web/package.json': JSON.stringify({ scripts: { build: 'vite build' }, devDependencies: { vite: '1' } }),
  'web/index.html': '<script src="https://accounts.google.com/gsi/client" async></script>',
  'web/src/main.js': "import { pull } from './sync.js';\n\n// ---------- boot ----------\nfunction boot() {\n  return pull();\n}\n",
  'web/src/auth.js': "export function signIn(credential) {\n  return fetch('/api/auth/google', { method: 'POST', body: credential });\n}\n",
  'web/src/sync.js': "export async function pull() {\n  return fetch(`/api/progress`);\n}\n",
  'api/pyproject.toml': '[project]\nrequires-python = ">=3.12"\ndependencies = [\n  "fastapi",\n  "uvicorn",\n  "psycopg[binary]",\n  "psycopg-pool",\n  "alembic",\n  "google-auth",\n]\n',
  'api/app/__init__.py': '',
  'api/app/main.py': 'from fastapi import FastAPI\nfrom .routes import auth, progress\n\napp = FastAPI()\napp.include_router(auth.router)\napp.include_router(progress.router)\n\n@app.get("/api/health")\ndef health():\n    return {"db": "ok"}\n',
  'api/app/db.py': 'from psycopg_pool import ConnectionPool\n\npool = ConnectionPool()\n\ndef get_conn():\n    return pool.connection()\n',
  'api/app/routes/__init__.py': '',
  'api/app/routes/auth.py': 'from fastapi import APIRouter\nfrom google.oauth2 import id_token\nfrom ..db import get_conn\n\nrouter = APIRouter(prefix="/api/auth")\n\n@router.post("/google")\ndef google_login():\n    return id_token\n\n@router.post("/logout")\ndef logout():\n    return None\n',
  'api/app/routes/progress.py': 'from fastapi import APIRouter\nfrom app.db import get_conn\n\nrouter = APIRouter(prefix="/api")\n\n@router.get("/progress")\ndef get_progress():\n    return get_conn()\n\n@router.put("/progress")\ndef put_progress():\n    return get_conn()\n',
  'api/alembic/env.py': 'config = None\n',
  'api/alembic/versions/0001_initial.py': MIGRATION_1,
  'api/tests/test_health.py': 'def test_health():\n    assert True\n',
  'infra/Caddyfile': 'kbh.example.com {\n  reverse_proxy 127.0.0.1:8000\n}\n',
  'infra/bootstrap.sh': '#!/bin/bash\napt-get install -y postgresql-17 caddy\n',
  'infra/deploy.sh': '#!/bin/bash\nuv sync --frozen\nalembic upgrade head\nsystemctl restart kanjisurasura-api\npg_dump kanjisurasura > /tmp/x\n',
  '.github/workflows/site.yml': 'name: Site\non:\n  push:\njobs:\n  site:\n    runs-on: x\n    steps:\n      - run: npm ci && npm run build\n      - run: aws s3 sync dist/ s3://kanjisurasura-site --delete\n      - run: aws cloudfront create-invalidation --paths /index.html\n',
  '.github/workflows/api.yml': 'name: API\non:\n  push:\njobs:\n  api:\n    runs-on: x\n    steps:\n      - run: uv run pytest\n      - run: aws ssm send-command --parameters commands=/opt/kanjisurasura/deploy.sh\n'
};

export function writeFixture(files, prefix = 'c4-plan5-') {
  const root = mkdtempSync(join(tmpdir(), prefix));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(root, dirname(rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}
