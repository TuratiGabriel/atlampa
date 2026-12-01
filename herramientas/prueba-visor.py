"""Prueba de humo del visor: lo abre en Edge (o Chrome) sin ventana y lee cómo quedó.

    python herramientas/prueba-visor.py                     # https://atlampa.vercel.app (lo publicado)
    python herramientas/prueba-visor.py http://127.0.0.1:8130/
    python herramientas/prueba-visor.py URL --fallas        # además prueba que las fallas se avisen

La página escribe en <body> data-visor-estado (cargando | listo | falla) y data-visor-fallas (cuántas).
Sale con 0 si todo está bien. Tarda ~30 s por página (el navegador corre el visor completo).
"""
import os
import re
import shutil
import subprocess
import sys
import tempfile

NAVEGADORES = [
    r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
    r'C:\Program Files\Google\Chrome\Application\chrome.exe',
    shutil.which('msedge') or '', shutil.which('google-chrome') or '', shutil.which('chromium') or '',
]


def navegador():
    for n in NAVEGADORES:
        if n and os.path.exists(n):
            return n
    sys.exit('No encontré Edge ni Chrome.')


def abre(url, espera_ms=30000):
    """Devuelve (estado, fallas) leídos del DOM final."""
    perfil = tempfile.mkdtemp(prefix='atlampa-prueba-')
    try:
        r = subprocess.run([navegador(), '--headless=new', '--user-data-dir=' + perfil, '--window-size=1600,900',
                            '--virtual-time-budget=%d' % espera_ms, '--dump-dom', url],
                           capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=espera_ms / 1000 + 60)
    finally:
        shutil.rmtree(perfil, ignore_errors=True)
    body = re.search(r'<body[^>]*>', r.stdout or '')
    if not body:
        return 'sin-dom', 0
    b = body.group(0)
    estado = (re.search(r'data-visor-estado="([^"]*)"', b) or [None, 'sin-estado'])[1]
    fallas = int((re.search(r'data-visor-fallas="(\d+)"', b) or [None, '0'])[1])
    return estado, fallas


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    base = args[0] if args else 'https://atlampa.vercel.app/'
    if not base.endswith('/'):
        base += '/'
    casos = [('la página abre completa', base, 'listo', 0)]
    if '--fallas' in sys.argv:
        casos += [
            ('una tarea de fondo falla: se avisa y lo demás se arma', base + '?falla=fondo', 'falla', 1),
            ('el modelo no baja: 3 intentos y pantalla de error', base + '?falla=bin', 'falla', 0),
        ]
    mal = 0
    for nombre, url, quiero, fallas_min in casos:
        estado, fallas = abre(url)
        ok = estado == quiero and fallas >= fallas_min and (fallas_min or quiero != 'listo' or fallas == 0)
        mal += not ok
        print(('  ok  ' if ok else '  MAL ') + nombre + '  (estado=%s, fallas=%d)  %s' % (estado, fallas, url))
    print('\nOK' if not mal else '\n%d prueba(s) mal' % mal)
    sys.exit(1 if mal else 0)


if __name__ == '__main__':
    main()
