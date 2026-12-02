"""Cliente Supabase en memoria para tests de servicios (select/eq/in_/order/insert/update/delete).

Imita postgrest 0.18 donde importa: maybe_single() devuelve None con 0 filas, count
solo con count="exact" y neq excluye NULL como ``<>`` en SQL.
"""

import uuid
from types import SimpleNamespace


class _Query:
    def __init__(self, db, name):
        self.db = db
        self.name = name
        self.filters = []
        self.op = "select"
        self.body = None
        self._single = False
        self._maybe = False
        self._count = None
        self._order = None
        self._limit = None
        self._offset = 0

    def select(self, *_a, count=None, **_k):
        self._count = count
        return self

    def eq(self, col, val):
        self.filters.append(lambda r: r.get(col) == val)
        return self

    def neq(self, col, val):
        # SQL ``<>``: NULL nunca cumple la comparación.
        self.filters.append(lambda r: r.get(col) is not None and r.get(col) != val)
        return self

    def match(self, criterios):
        for col, val in criterios.items():
            self.eq(col, val)
        return self

    def maybe_single(self):
        """postgrest 0.18: execute() devuelve None con 0 filas y lanza con más de 1."""
        self._maybe = True
        return self

    def range(self, desde, hasta):
        self._offset = desde
        self._limit = hasta - desde + 1
        return self

    def in_(self, col, vals):
        vals = list(vals)
        self.filters.append(lambda r: r.get(col) in vals)
        return self

    def filter(self, col, op, val):
        """Solo ``col->>clave`` con eq (filtro por campo JSON)."""
        assert op == "eq"
        if "->>" in col:
            base, clave = col.split("->>", 1)
            self.filters.append(lambda r: (r.get(base) or {}).get(clave) == val)
        else:
            self.filters.append(lambda r: r.get(col) == val)
        return self

    def like(self, col, patron):
        """Solo comodín ``%`` al principio o al final."""
        ini, fin = patron.startswith("%"), patron.endswith("%")
        nucleo = patron.strip("%")
        def ok(r):
            v = r.get(col)
            if v is None:
                return False
            return nucleo in v if ini and fin else v.endswith(nucleo) if ini else v.startswith(nucleo) if fin else v == nucleo
        self.filters.append(ok)
        return self

    def gt(self, col, val):
        self.filters.append(lambda r: r.get(col) is not None and r.get(col) > val)
        return self

    def gte(self, col, val):
        self.filters.append(lambda r: r.get(col) is not None and r.get(col) >= val)
        return self

    def lt(self, col, val):
        self.filters.append(lambda r: r.get(col) is not None and r.get(col) < val)
        return self

    def contains(self, col, vals):
        vals = list(vals)
        self.filters.append(lambda r: all(v in (r.get(col) or []) for v in vals))
        return self

    def lte(self, col, val):
        self.filters.append(lambda r: r.get(col) is not None and r.get(col) <= val)
        return self

    def or_(self, expresion):
        """``col.eq.v``, ``col.neq.v``, ``col.is.null`` y ``and(...)`` separados por comas (OR)."""
        def partir(texto):
            partes, nivel, actual = [], 0, ""
            for c in texto:
                if c == "(":
                    nivel += 1
                elif c == ")":
                    nivel -= 1
                if c == "," and nivel == 0:
                    partes.append(actual)
                    actual = ""
                else:
                    actual += c
            partes.append(actual)
            return partes

        def condicion(parte):
            if parte.startswith("and(") and parte.endswith(")"):
                internas = [condicion(p) for p in partir(parte[4:-1])]
                return lambda r: all(c(r) for c in internas)
            col, op, val = parte.split(".", 2)
            if op == "eq":
                return lambda r: r.get(col) is not None and str(r.get(col)).lower() == val.lower()
            if op == "neq":
                return lambda r: r.get(col) is not None and str(r.get(col)).lower() != val.lower()
            if op == "is" and val == "null":
                return lambda r: r.get(col) is None
            raise NotImplementedError(f"or_ no soporta {parte}")
        condiciones = [condicion(p) for p in partir(expresion)]
        self.filters.append(lambda r: any(c(r) for c in condiciones))
        return self

    def is_(self, col, val):
        self.filters.append(lambda r: r.get(col) is None if val == "null" else r.get(col) == val)
        return self

    @property
    def not_(self):
        outer = self

        class _Not:
            def is_(self, col, val):
                outer.filters.append(
                    lambda r: r.get(col) is not None if val == "null" else r.get(col) != val
                )
                return outer

        return _Not()

    def order(self, col, desc=False):
        self._order = (col, desc)
        return self

    def limit(self, n):
        self._limit = n
        return self

    def single(self):
        self._single = True
        return self

    def insert(self, body):
        self.op, self.body = "insert", body
        return self

    def update(self, body):
        self.op, self.body = "update", body
        return self

    def upsert(self, body, **_k):
        self.op, self.body = "insert", body
        return self

    def delete(self):
        self.op = "delete"
        return self

    def _rows(self):
        rows = self.db.tables.setdefault(self.name, [])
        return [r for r in rows if all(f(r) for f in self.filters)]

    def execute(self):
        rows = self.db.tables.setdefault(self.name, [])
        if self.op == "insert":
            hook = self.db.insert_hooks.get(self.name)
            if hook:
                hook(self.body)
            cuerpos = self.body if isinstance(self.body, list) else [self.body]
            nuevos = [{"id": str(uuid.uuid4()), **b} for b in cuerpos]
            rows.extend(nuevos)
            return SimpleNamespace(data=nuevos)
        if self.op == "update":
            hit = self._rows()
            for r in hit:
                r.update(self.body)
            return SimpleNamespace(data=hit)
        if self.op == "delete":
            hit = self._rows()
            self.db.tables[self.name] = [r for r in rows if r not in hit]
            return SimpleNamespace(data=hit)
        hit = [dict(r) for r in self._rows()]
        total = len(hit)
        if self._order:
            col, desc = self._order
            hit.sort(key=lambda r: (r.get(col) is None, r.get(col)), reverse=desc)
        if self._offset:
            hit = hit[self._offset:]
        if self._limit is not None:
            hit = hit[: self._limit]
        count = total if self._count == "exact" else None
        if self._maybe:
            if not hit:
                return None
            if len(hit) > 1:
                raise RuntimeError("maybe_single: la consulta devolvió más de una fila")
            return SimpleNamespace(data=hit[0], count=count)
        if self._single:
            return SimpleNamespace(data=hit[0] if hit else None, count=count)
        return SimpleNamespace(data=hit, count=count)


class FakeSupabase:
    def __init__(self, tables=None):
        self.tables = {
            k: [{"id": str(uuid.uuid4()), **r} for r in v] for k, v in (tables or {}).items()
        }
        self.insert_hooks = {}

    def table(self, name):
        return _Query(self, name)
