"""Rotación de DeepL y respaldo de IA, con un DeepL simulado (sin red)."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ["PUENTE_DATA_DIR"] = tempfile.mkdtemp()
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import requests  # noqa: E402
from puente import deepl, llm, translate  # noqa: E402


class Respuesta:
    def __init__(self, codigo, textos):
        self.status_code, self._textos = codigo, textos

    def json(self):
        return {"translations": [{"text": "D:" + t} for t in self._textos]}


class Sesion:
    def __init__(self, codigos):
        self.codigos, self.usadas = codigos, []

    def post(self, url, json, headers, timeout):
        clave = headers["Authorization"].split()[-1]
        self.usadas.append(clave)
        if self.codigos[clave] == "red":
            raise requests.ConnectionError()
        return Respuesta(self.codigos[clave], json["text"])


class Pruebas(unittest.TestCase):
    def correr(self, codigos, uso="solo", ia_falla=False, veces=1):
        deepl.olvidar_estado()
        s = Sesion(codigos)
        cfg = {"proveedor": "freellmapi", "deepl_claves": [*codigos, ""], "deepl_uso": uso}
        efecto = llm.LLMError("caído", fatal=True) if ia_falla else ['{"traducciones": ["IA"]}'] * veces
        with mock.patch.object(deepl, "_sesion", return_value=s), mock.patch.object(deepl, "PAUSA", 0), \
                mock.patch.object(translate.glossary, "coincidencias", return_value=[]), \
                mock.patch.object(llm, "chat", side_effect=efecto) as chat:
            r = [translate.traducir_textos(["hello"], "en", "es", [], cfg) for _ in range(veces)][-1]
        return r, s.usadas, chat.call_count

    def test_rota_y_recuerda_la_agotada(self):
        self.assertEqual(self.correr({"a": 456, "b": 200}, veces=2), (["D:hello"], ["a", "b", "b"], 0))

    def test_clave_rechazada(self):
        self.assertEqual(self.correr({"a": 403, "b": 200})[0], ["D:hello"])

    def test_todas_agotadas_pasa_a_ia(self):
        self.assertEqual(self.correr({"a": 456, "b": 456}, veces=2), (["IA"], ["a", "b"], 2))

    def test_saturado_y_sin_red_pasan_a_ia(self):
        self.assertEqual(self.correr({"a": 429})[0], ["IA"])
        self.assertEqual(self.correr({"a": "red"})[0], ["IA"])

    def test_revision(self):
        self.assertEqual(self.correr({"a": 200}, "revisar")[0], ["IA"])
        self.assertEqual(self.correr({"a": 200}, "revisar", ia_falla=True)[0], ["D:hello"])


if __name__ == "__main__":
    unittest.main()
