import sys
from rapidocr_onnxruntime import RapidOCR
sys.stdout.reconfigure(encoding="utf-8")
engine=RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
rows,_=engine(sys.argv[1])
print("\n".join(row[1] for row in rows or []))
