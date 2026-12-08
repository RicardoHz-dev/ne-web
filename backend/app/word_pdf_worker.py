# Conversión a PDF desactivada.
# """Proceso aislado de Word para docx2pdf en Windows."""
# import sys
# from unittest.mock import patch
#
#
# def main():
#     import pythoncom
#     import win32com.client
#     from docx2pdf import convert
#
#     pythoncom.CoInitialize()
#     word = None
#     try:
#         # Instancia exclusiva: no cerrar documentos que el usuario tenga abiertos.
#         word = win32com.client.DispatchEx("Word.Application")
#         word.Visible = False
#         word.DisplayAlerts = 0
#         word.AutomationSecurity = 3  # Deshabilitar macros de documentos cargados.
#         original_dispatch = win32com.client.Dispatch
#
#         def isolated_dispatch(dispatch, *args, **kwargs):
#             if isinstance(dispatch, str) and dispatch == "Word.Application":
#                 return word
#             # pywin32 usa Dispatch también para envolver Documents y Document.
#             return original_dispatch(dispatch, *args, **kwargs)
#
#         with patch("win32com.client.Dispatch", side_effect=isolated_dispatch):
#             convert(sys.argv[1], sys.argv[2], keep_active=True)
#     finally:
#         try:
#             if word is not None:
#                 word.Quit(SaveChanges=0)
#         finally:
#             pythoncom.CoUninitialize()
#
#
# if __name__ == "__main__":
#     try:
#         main()
#     except Exception as exc:
#         print(str(exc), file=sys.stderr)
#         sys.exit(1)
