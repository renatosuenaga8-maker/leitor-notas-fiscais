import json, subprocess, random
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw, ImageOps
import numpy as np
OUT='exemplos/'
random.seed(7); np.random.seed(7)
def render(pdf, dpi):
    subprocess.run(['pdftoppm','-r',str(dpi),'-png','-singlefile',pdf,pdf[:-4]], check=True)
    return Image.open(pdf[:-4]+'.png').convert('RGB')
def coeffs(src, dst):
    m=[]
    for (x,y),(u,v) in zip(dst,src):
        m.append([x,y,1,0,0,0,-u*x,-u*y]); m.append([0,0,0,x,y,1,-v*x,-v*y])
    A=np.array(m,float); B=np.array(src,float).reshape(8)
    return np.linalg.solve(A,B)
def phone_photo(img, out, bg=(118,92,66), angle=-4, persp=0.04, shadow=True, size=(1500,2000)):
    W,H = size; canvas = Image.new('RGB',(W,H),bg)
    # wood-ish texture
    a = np.array(canvas).astype(float)
    a += (np.sin(np.linspace(0,60,H))[:,None]*10 + np.random.normal(0,6,(H,W)))[...,None]
    canvas = Image.fromarray(np.clip(a,0,255).astype('uint8'))
    sc = min(W*.8/img.width, H*.86/img.height); img = img.resize((int(img.width*sc), int(img.height*sc)), Image.LANCZOS)
    w,h = img.size; d = persp
    src=[(0,0),(w,0),(w,h),(0,h)]
    dst=[(w*d,h*d*.4),(w*(1-d*.3),0),(w,h),(0,h*(1-d*.2))]
    rgba = img.convert('RGBA').transform((w,h), Image.PERSPECTIVE, coeffs(src,dst), Image.BICUBIC)
    rgba = rgba.rotate(angle, expand=True, resample=Image.BICUBIC)
    x,y = (W-rgba.width)//2, (H-rgba.height)//2
    sh = Image.new('L', rgba.size, 0); sh.paste(rgba.split()[3]); sh = sh.filter(ImageFilter.GaussianBlur(18))
    canvas.paste((30,22,15), (x+18,y+22), sh.point(lambda p:p*.6))
    canvas.paste(rgba, (x,y), rgba)
    # lighting gradient
    g = np.linspace(1.05,.78,W)[None,:]*np.linspace(1.02,.86,H)[:,None]
    a = np.array(canvas).astype(float)*g[...,None]
    if shadow:  # soft phone shadow blob
        yy,xx = np.mgrid[0:H,0:W]; blob = np.exp(-(((xx-W*.8)/(W*.3))**2+((yy-H*.15)/(H*.25))**2))
        a *= (1-.25*blob)[...,None]
    a += np.random.normal(0,4,a.shape)
    out_img = Image.fromarray(np.clip(a,0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(.7))
    out_img.save(out, quality=82)
def scanned(img, out):
    g = ImageOps.grayscale(img).rotate(1.2, expand=True, fillcolor=255, resample=Image.BICUBIC)
    a = np.array(g).astype(float); a = a*.93+10 + np.random.normal(0,5,a.shape)
    a[:, :18] *= .7  # scanner edge
    Image.fromarray(np.clip(a,0,255).astype('uint8')).filter(ImageFilter.GaussianBlur(.5)).save(out, quality=78)
if __name__ == "__main__":
    P = json.load(open("tmp_paths.json"))
    phone_photo(render(P["p2"], 220), OUT + "02-nfce-restaurante-foto.jpg", angle=-5, size=(1400, 2100))
    phone_photo(render(P["p4"], 170), OUT + "04-boleto-condominio-foto.jpg", bg=(190, 190, 196), angle=3, persp=.05)
    scanned(render(P["p5"], 160), OUT + "05-nfse-contabilidade-digitalizada.jpg")
