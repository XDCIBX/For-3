# Головы героев: make.py base | <класс-номер>… (воин, маг… — specs.py; оборотень 1–3 — wolf.py)
import sys
from bake import *; from specs import R
O=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../client/dev/heads/'); os.makedirs(O,exist_ok=True)
if sys.argv[1]=='base': pack_base(O+'base.bin')
else:
    for n in sys.argv[1:]:
        if n in('werewolf-1','werewolf-2','werewolf-3'):
            import wolf; r=wolf.build(wolf.WR[int(n[-1])]); print(n,wolf.pack(r,O+n),flush=True); continue
        r=build(R[n]); print(n,pack(r,O+n),flush=True)
