from pptx import Presentation
from pptx.util import Emu
import sys

for caminho in sys.argv[1:]:
    prs = Presentation(caminho)
    largura = Emu(prs.slide_width).inches
    altura = Emu(prs.slide_height).inches
    print(f"{caminho}: slides={len(prs.slides)} {largura:.2f}x{altura:.2f}in")
    for i, slide in enumerate(prs.slides, 1):
        textos = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip().replace("\n", " / ")
                if t:
                    textos.append(t)
        print(f"  {i:02d} {textos[0][:60] if textos else '(vazio)'} | shapes={len(slide.shapes)}")
