"""Serve only the packaged public web directory on the loopback interface."""
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import argparse,functools,threading,webbrowser,socket
parser=argparse.ArgumentParser()
parser.add_argument('--port',type=int,default=8765)
parser.add_argument('--no-open',action='store_true')
args=parser.parse_args()
root=Path(__file__).resolve().parent/'web'
handler=functools.partial(SimpleHTTPRequestHandler,directory=str(root))
SimpleHTTPRequestHandler.extensions_map.update({'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json','.bcmap':'application/octet-stream'})
try: server=ThreadingHTTPServer(('127.0.0.1',args.port),handler)
except OSError as err:
 if err.errno not in (48,98,10048): raise
 server=ThreadingHTTPServer(('127.0.0.1',0),handler)
url='http://127.0.0.1:%d/'%server.server_port
print('Local URL: '+url+'  (Ctrl+C to stop)',flush=True)
if not args.no_open: threading.Timer(.35,lambda:webbrowser.open(url)).start()
try:server.serve_forever()
except KeyboardInterrupt:pass
finally:server.server_close()
