import json, datetime as dt
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.graphics.barcode.common import I2of5
from reportlab.graphics.barcode.code128 import Code128
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF
from reportlab.lib.colors import Color, black, HexColor

F = '/usr/share/fonts/truetype/dejavu/'
pdfmetrics.registerFont(TTFont('S', F+'DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('SB', F+'DejaVuSans-Bold.ttf'))
pdfmetrics.registerFont(TTFont('M', F+'DejaVuSansMono.ttf'))
OUT = 'exemplos/'
WM = 'DOCUMENTO FICTÍCIO · DEMONSTRAÇÃO · SEM VALOR FISCAL'

def cnpj(root, br='0001'):
    d = [int(c) for c in root+br]
    for w in ([5,4,3,2,9,8,7,6,5,4,3,2],[6,5,4,3,2,9,8,7,6,5,4,3,2]):
        r = sum(a*b for a,b in zip(d,w)) % 11
        d.append(0 if r < 2 else 11-r)
    s = ''.join(map(str,d))
    return f'{s[:2]}.{s[2:5]}.{s[5:8]}/{s[8:12]}-{s[12:]}', s

def mod11_chave(n):
    w, s = 2, 0
    for c in reversed(n):
        s += int(c)*w; w = 2 if w == 9 else w+1
    r = s % 11
    return n + str(0 if r < 2 else 11-r)

def chave_nfe(uf, aamm, cnpj14, mod, serie, nnf, cnf):
    return mod11_chave(f'{uf}{aamm}{cnpj14}{mod}{serie:03d}{nnf:09d}1{cnf:08d}')

def mod10(n):
    s, w = 0, 2
    for c in reversed(n):
        p = int(c)*w; s += p//10 + p%10; w = 1 if w == 2 else 2
    return str((10 - s%10) % 10)

def boleto(banco, venc, valor_cent, livre):
    fator = (venc - dt.date(2025,2,22)).days + 1000
    assert 1000 <= fator <= 9999
    sem = f'{banco}9{fator:04d}{valor_cent:010d}{livre}'
    s, w = 0, 2
    for c in reversed(sem):
        s += int(c)*w; w = 2 if w == 9 else w+1
    dv = 11 - s % 11
    if dv in (0,10,11): dv = 1
    barra = sem[:4] + str(dv) + sem[4:]
    c1 = barra[:4] + livre[:5]; c2 = livre[5:15]; c3 = livre[15:25]
    c1 += mod10(c1); c2 += mod10(c2); c3 += mod10(c3)
    linha = f'{c1[:5]}.{c1[5:]} {c2[:5]}.{c2[5:]} {c3[:5]}.{c3[5:]} {dv} {fator:04d}{valor_cent:010d}'
    return barra, linha

def brl(c): return 'R$ ' + f'{c/100:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
def num(c): return f'{c/100:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')

def watermark(c, w, h, size=26):
    c.saveState(); c.setFillColor(Color(.55,.55,.55,alpha=.16)); c.setFont('SB', size)
    c.translate(w/2, h/2); c.rotate(32)
    for dy in (-h*.33, 0, h*.33): c.drawCentredString(0, dy, WM)
    c.restoreState()

def box(c, x, y, w, h, label, value='', size=9, font='S'):
    c.setLineWidth(.6); c.rect(x, y, w, h)
    c.setFont('S', 5.8); c.drawString(x+1.5*mm, y+h-2.6*mm, label.upper())
    if value != '':
        c.setFont(font, size); c.drawString(x+1.5*mm, y+1.8*mm, value)

def qr(c, text, x, y, size):
    q = QrCodeWidget(text); b = q.getBounds(); bw, bh = b[2]-b[0], b[3]-b[1]
    d = Drawing(size, size, transform=[size/bw,0,0,size/bh,0,0]); d.add(q); renderPDF.draw(d, c, x, y)

gab = {}

# ---------- 1. DANFE NF-e (PDF) ----------
def danfe():
    emi_nome = 'Papelaria Exemplo Comércio de Materiais Ltda'
    emi_cnpj, emi14 = cnpj('47318265')
    dest_nome = 'Cliente Demonstração Serviços Ltda'
    dest_cnpj, _ = cnpj('63920154')
    itens = [('00121','Papel sulfite A4 75g - caixa c/ 10 resmas','48025610','CX',2,22990),
             ('00488','Toner compatível para impressora laser','84439933','UN',1,18990),
             ('01033','Caneta esferográfica azul - caixa c/ 50','96081000','CX',1,4250),
             ('00715','Pasta suspensa kraft - pacote c/ 25','48203000','PC',1,2830),
             ('00902','Grampeador de mesa 26/6','84729010','UN',1,1270)]
    tot = sum(q*v for *_,q,v in itens)
    data = dt.date(2026,12,18)
    ch = chave_nfe('35','2612',emi14,'55',1,18427,52038114)
    path = OUT+'01-nfe-papelaria.pdf'
    c = canvas.Canvas(path, pagesize=A4); W,H = A4; L = 12*mm; R = W-12*mm; cw = R-L
    y = H-14*mm
    # canhoto
    c.setLineWidth(.6); c.rect(L, y-14*mm, cw, 14*mm)
    c.setFont('S',6.5); c.drawString(L+2*mm, y-4*mm, f'RECEBEMOS DE {emi_nome.upper()} OS PRODUTOS DA NOTA FISCAL AO LADO')
    c.drawString(L+2*mm, y-11*mm, 'DATA DE RECEBIMENTO: ____/____/______    ASSINATURA DO RECEBEDOR: ____________________')
    c.line(R-40*mm, y, R-40*mm, y-14*mm)
    c.setFont('SB',9); c.drawCentredString(R-20*mm, y-6*mm, 'NF-e'); c.setFont('SB',7.5); c.drawCentredString(R-20*mm, y-11*mm, 'Nº 000.018.427 Série 001')
    y -= 18*mm
    # cabeçalho
    hh = 34*mm
    c.rect(L, y-hh, 80*mm, hh)
    c.setFont('SB',10.5); c.drawString(L+3*mm, y-8*mm, 'Papelaria Exemplo')
    c.setFont('S',7.2)
    for i,t in enumerate([emi_nome,'Rua das Amostras, 100 - Centro','Cidade Exemplo - SP  CEP 01000-000','Fone: (11) 0000-0000']):
        c.drawString(L+3*mm, y-13*mm-i*3.6*mm, t)
    c.rect(L+80*mm, y-hh, 34*mm, hh)
    c.setFont('SB',12); c.drawCentredString(L+97*mm, y-7*mm, 'DANFE')
    c.setFont('S',6.3)
    for i,t in enumerate(['Documento Auxiliar da','Nota Fiscal Eletrônica','0 - ENTRADA','1 - SAÍDA   [1]']):
        c.drawCentredString(L+97*mm, y-11*mm-i*3*mm, t)
    c.setFont('SB',7.5); c.drawCentredString(L+97*mm, y-25*mm, 'Nº 000.018.427'); c.setFont('SB',6.5); c.drawCentredString(L+97*mm, y-29.5*mm, 'SÉRIE 001 · FOLHA 1/1')
    x0 = L+114*mm; c.rect(x0, y-hh, R-x0, hh)
    bc = Code128(ch, barHeight=11*mm, barWidth=.2*mm); bc.drawOn(c, x0+1*mm, y-14*mm)
    c.setFont('S',5.8); c.drawString(x0+2*mm, y-17.5*mm, 'CHAVE DE ACESSO')
    c.setFont('M',6.3); c.drawString(x0+2*mm, y-21*mm, ' '.join(ch[i:i+4] for i in range(0,44,4)))
    c.setFont('S',6.3); c.drawString(x0+2*mm, y-26*mm, 'Consulta de autenticidade no portal nacional da NF-e')
    c.drawString(x0+2*mm, y-29.5*mm, '(documento fictício: não consta em nenhum portal)')
    y -= hh
    box(c, L, y-8*mm, 114*mm, 8*mm, 'Natureza da operação', 'VENDA DE MERCADORIA ADQUIRIDA DE TERCEIROS', 8)
    box(c, L+114*mm, y-8*mm, R-L-114*mm, 8*mm, 'Protocolo de autorização de uso', '000000000000000 - 18/12/2026 14:22:07', 7.5)
    y -= 8*mm
    box(c, L, y-8*mm, 62*mm, 8*mm, 'Inscrição estadual', '000.000.000.000', 8)
    box(c, L+62*mm, y-8*mm, 62*mm, 8*mm, 'Insc. estadual do subst. trib.', '', 8)
    box(c, L+124*mm, y-8*mm, R-L-124*mm, 8*mm, 'CNPJ', emi_cnpj, 9, 'SB')
    y -= 12*mm
    c.setFont('SB',7); c.drawString(L, y+1*mm, 'DESTINATÁRIO / REMETENTE')
    box(c, L, y-8*mm, 118*mm, 8*mm, 'Nome / razão social', dest_nome.upper(), 8)
    box(c, L+118*mm, y-8*mm, 40*mm, 8*mm, 'CNPJ / CPF', dest_cnpj, 8)
    box(c, L+158*mm, y-8*mm, R-L-158*mm, 8*mm, 'Data da emissão', data.strftime('%d/%m/%Y'), 8.5, 'SB')
    y -= 8*mm
    box(c, L, y-8*mm, 90*mm, 8*mm, 'Endereço', 'AV. DOS TESTES, 2000 - SALA 5', 8)
    box(c, L+90*mm, y-8*mm, 40*mm, 8*mm, 'Bairro', 'JARDIM MODELO', 8)
    box(c, L+130*mm, y-8*mm, 28*mm, 8*mm, 'CEP', '01000-001', 8)
    box(c, L+158*mm, y-8*mm, R-L-158*mm, 8*mm, 'Data da saída', data.strftime('%d/%m/%Y'), 8)
    y -= 12*mm
    c.setFont('SB',7); c.drawString(L, y+1*mm, 'CÁLCULO DO IMPOSTO')
    w5 = cw/5
    for i,(lb,v) in enumerate([('Base de cálc. do ICMS',num(tot)),('Valor do ICMS',num(round(tot*.18))),('Valor do frete','0,00'),('Outras despesas','0,00'),('Valor total dos produtos',num(tot))]):
        box(c, L+i*w5, y-8*mm, w5, 8*mm, lb, v, 8.5)
    y -= 8*mm
    for i,(lb,v) in enumerate([('Valor do seguro','0,00'),('Desconto','0,00'),('Valor do IPI','0,00'),('Valor aprox. tributos',num(round(tot*.2814))),('Valor total da nota',num(tot))]):
        box(c, L+i*w5, y-8*mm, w5, 8*mm, lb, v, 9 if i==4 else 8.5, 'SB' if i==4 else 'S')
    y -= 12*mm
    c.setFont('SB',7); c.drawString(L, y+1*mm, 'DADOS DOS PRODUTOS / SERVIÇOS')
    cols = [('CÓD.',14),('DESCRIÇÃO DO PRODUTO / SERVIÇO',72),('NCM',17),('CFOP',11),('UN',9),('QTD.',12),('V. UNIT.',20),('V. TOTAL',R/mm-L/mm-155)]
    c.rect(L, y-6*mm, cw, 6*mm); x = L; c.setFont('SB',6)
    for t,wd in cols: c.drawString(x+1*mm, y-4*mm, t); x += wd*mm
    y -= 6*mm; c.setFont('S',7)
    for cod,desc,ncm,un,q,v in itens:
        vals = [cod,desc,ncm,'5102',un,f'{q:.4f}'.replace('.',','),num(v),num(q*v)]
        x = L
        for (t,wd),val in zip(cols,vals): c.drawString(x+1*mm, y-4.2*mm, val); x += wd*mm
        y -= 6*mm
    c.rect(L, y, cw, 6*mm*len(itens))
    y -= 6*mm
    c.setFont('SB',7); c.drawString(L, y+1*mm, 'DADOS ADICIONAIS')
    c.rect(L, y-22*mm, cw, 22*mm); c.setFont('S',7)
    for i,t in enumerate(['Documento fictício criado apenas para demonstração de um leitor automático de notas fiscais.',
                          'Empresas, CNPJs, endereços e chave de acesso foram inventados. Sem valor fiscal.',
                          'Pagamento: boleto bancário, vencimento em 17/01/2027.']):
        c.drawString(L+2*mm, y-5*mm-i*4*mm, t)
    watermark(c, W, H); c.showPage(); c.save()
    gab['01-nfe-papelaria.pdf'] = dict(tipo='NF-e (DANFE)', emissor=emi_nome, cnpj_emissor=emi_cnpj, destinatario=dest_nome,
        cnpj_destinatario=dest_cnpj, numero='18427', serie='1', data_emissao='18/12/2026', valor_total=brl(tot), vencimento='17/01/2027',
        chave_acesso=ch, categoria='Material de escritório', itens=len(itens))

# ---------- 2. NFC-e cupom (foto) ----------
def nfce():
    emi = 'Restaurante Sabor de Exemplo Ltda'; emi_cnpj, emi14 = cnpj('82047193')
    itens = [('Prato executivo frango grelhado',2,3290),('Suco natural laranja 500ml',2,990),('Pudim de leite',1,1150),('Café expresso',1,500)]
    sub = sum(q*v for _,q,v in itens); taxa = 0; tot = sub
    ch = chave_nfe('35','2612',emi14,'65',3,90412,71520936)
    W = 80*mm; H = 205*mm; path = '02-nfce.pdf'
    c = canvas.Canvas(path, pagesize=(W,H)); y = H-8*mm; cx = W/2
    def ctr(t, f='S', s=7.5):
        nonlocal y; c.setFont(f,s); c.drawCentredString(cx, y, t); y -= s*0.48*mm+1.2*mm
    def lr(a, b, f='S', s=7.5):
        nonlocal y; c.setFont(f,s); c.drawString(4*mm, y, a); c.drawRightString(W-4*mm, y, b); y -= s*0.48*mm+1.2*mm
    def sep():
        nonlocal y; c.setDash(1,1.5); c.line(4*mm, y+1*mm, W-4*mm, y+1*mm); c.setDash(); y -= 2.5*mm
    ctr('SABOR DE EXEMPLO','SB',11); ctr(emi.upper(),'S',6.8); ctr('CNPJ: '+emi_cnpj,'S',7.2); ctr('Rua dos Protótipos, 45 - Vila Teste'); ctr('Cidade Exemplo - SP')
    sep(); ctr('DOCUMENTO AUXILIAR DA NOTA FISCAL','SB',7); ctr('DE CONSUMIDOR ELETRÔNICA','SB',7); sep()
    c.setFont('SB',6.8); c.drawString(4*mm,y,'DESCRIÇÃO'); c.drawRightString(W-4*mm,y,'TOTAL'); y -= 4.2*mm
    for d,q,v in itens:
        c.setFont('S',7); c.drawString(4*mm,y,d); y -= 3.6*mm
        lr(f'  {q} UN x {num(v)}', num(q*v))
    sep(); lr('Qtd. total de itens', str(sum(q for _,q,_ in itens))); lr('VALOR TOTAL R$', num(tot), 'SB', 9.5)
    lr('FORMA DE PAGAMENTO','VALOR PAGO','SB',6.8); lr('Cartão de crédito', num(tot))
    sep(); ctr('Consulte pela chave de acesso em','S',6.8); ctr('portal estadual da NFC-e (fictício)','S',6.8)
    c.setFont('M',6.6)
    for i in range(0,44,24): c.drawCentredString(cx, y, ' '.join(ch[j:j+4] for j in range(i,min(i+24,44),4))); y -= 3.4*mm
    sep(); ctr('CONSUMIDOR NÃO IDENTIFICADO','SB',7)
    ctr('NFC-e nº 000090412  Série 003','S',7.2); ctr('Emissão: 21/12/2026 13:47:52','SB',7.5); ctr('Protocolo: 000000000000000','S',6.8)
    qr(c, 'DOCUMENTO FICTICIO - DEMONSTRACAO - LEITOR DE NOTAS', cx-17*mm, y-34*mm, 34*mm); y -= 38*mm
    ctr('Tributos totais incidentes (Lei 12.741/2012): R$ '+num(round(tot*.1345)),'S',6.2)
    ctr('Obrigado pela preferência!','S',7)
    c.saveState(); c.setFillColor(Color(.5,.5,.5,alpha=.17)); c.setFont('SB',10); c.translate(cx,H/2); c.rotate(62)
    for dy in (-22*mm,0,22*mm): c.drawCentredString(0,dy,'DOCUMENTO FICTÍCIO · DEMONSTRAÇÃO')
    c.restoreState(); c.showPage(); c.save()
    gab['02-nfce-restaurante-foto.jpg'] = dict(tipo='NFC-e (cupom)', emissor=emi, cnpj_emissor=emi_cnpj, numero='90412', serie='3',
        data_emissao='21/12/2026', valor_total=brl(tot), forma_pagamento='Cartão de crédito', chave_acesso=ch, categoria='Alimentação', itens=len(itens))
    return path

# ---------- 3/4. Boletos ----------
def boleto_pdf(fname, benef, benef_root, pagador, pag_root, doc, emissao, venc, valor, livre, instr, desc, categoria):
    b_cnpj,_ = cnpj(benef_root); p_cnpj,_ = cnpj(pag_root)
    barra, linha = boleto('999', venc, valor, livre)
    path = OUT+fname if fname.endswith('.pdf') else ''+fname.replace('.jpg','.pdf')
    c = canvas.Canvas(path, pagesize=A4); W,H = A4; L = 12*mm; R = W-12*mm; cw = R-L
    def header(y):
        c.setFont('SB',12); c.drawString(L, y+2*mm, 'Banco Exemplo')
        c.setLineWidth(1.2); c.line(L+38*mm, y, L+38*mm, y+7*mm); c.line(L+56*mm, y, L+56*mm, y+7*mm)
        c.setFont('SB',13); c.drawCentredString(L+47*mm, y+1.8*mm, '999-X')
        c.setFont('SB',10.2); c.drawRightString(R, y+2*mm, linha); c.setLineWidth(.6); c.line(L, y, R, y)
    # recibo do pagador
    y = H-22*mm; c.setFont('S',7); c.drawString(L, y+12*mm, desc)
    header(y); y -= 8*mm
    box(c, L, y, cw*.55, 8*mm, 'Beneficiário', benef, 8); box(c, L+cw*.55, y, cw*.25, 8*mm, 'CNPJ do beneficiário', b_cnpj, 8)
    box(c, L+cw*.8, y, cw*.2, 8*mm, 'Vencimento', venc.strftime('%d/%m/%Y'), 9, 'SB'); y -= 8*mm
    box(c, L, y, cw*.55, 8*mm, 'Pagador', pagador, 8); box(c, L+cw*.55, y, cw*.25, 8*mm, 'Nº do documento', doc, 8)
    box(c, L+cw*.8, y, cw*.2, 8*mm, 'Valor do documento', num(valor), 9, 'SB'); y -= 6*mm
    c.setFont('S',6.5); c.drawString(L, y, 'RECIBO DO PAGADOR'); c.drawRightString(R, y, 'Autenticação mecânica')
    y -= 12*mm; c.setDash(3,2); c.line(L, y, R, y); c.setDash(); c.setFont('S',6); c.drawRightString(R, y+1.2*mm, 'corte aqui')
    # ficha de compensação
    y -= 14*mm; header(y)
    rows = [
        [('Local de pagamento','Pagável em qualquer banco até o vencimento',.78,8,'S'),('Vencimento',venc.strftime('%d/%m/%Y'),.22,9.5,'SB')],
        [('Beneficiário',f'{benef}  CNPJ {b_cnpj}',.78,7.6,'S'),('Agência / código do beneficiário','0001 / 000123-4',.22,8,'S')],
        [('Data do documento',emissao.strftime('%d/%m/%Y'),.16,8,'S'),('Nº do documento',doc,.2,8,'S'),('Espécie doc.','DM',.1,8,'S'),('Aceite','N',.08,8,'S'),('Data process.',emissao.strftime('%d/%m/%Y'),.24,8,'S'),('Nosso número',livre[9:20],.22,8,'S')],
        [('Uso do banco','',.16,8,'S'),('Carteira','09',.1,8,'S'),('Espécie','R$',.1,8,'S'),('Quantidade','',.18,8,'S'),('Valor','',.24,8,'S'),('(=) Valor do documento',num(valor),.22,9.5,'SB')],
    ]
    y -= 9*mm
    for row in rows:
        x = L
        for lb,v,frac,s,f in row: box(c, x, y, cw*frac, 9*mm, lb, v, s, f); x += cw*frac
        y -= 9*mm
    ih = 36*mm; y -= ih - 9*mm
    c.rect(L, y, cw*.78, ih); c.setFont('S',5.8); c.drawString(L+1.5*mm, y+ih-2.6*mm, 'INSTRUÇÕES (TEXTO DE RESPONSABILIDADE DO BENEFICIÁRIO)')
    c.setFont('S',7.6)
    for i,t in enumerate(instr+['Documento fictício para demonstração. Não pague: este boleto não existe.']): c.drawString(L+2*mm, y+ih-8*mm-i*4.2*mm, t)
    for i,lb in enumerate(['(-) Desconto / abatimento','(-) Outras deduções','(+) Mora / multa','(+) Outros acréscimos']):
        box(c, L+cw*.78, y+ih-(i+1)*9*mm, cw*.22, 9*mm, lb)
    y -= 16*mm; c.rect(L, y, cw, 16*mm)
    c.setFont('S',5.8); c.drawString(L+1.5*mm, y+13.4*mm, 'PAGADOR')
    c.setFont('S',8); c.drawString(L+2*mm, y+8.5*mm, f'{pagador}  CNPJ {p_cnpj}'); c.drawString(L+2*mm, y+4*mm, 'Av. dos Testes, 2000 - Sala 5 - Jardim Modelo - Cidade Exemplo/SP - CEP 01000-001')
    y -= 18*mm
    bc = I2of5(barra, barWidth=.33*mm, ratio=3, barHeight=13*mm, checksum=0, bearers=0, quiet=0); bc.drawOn(c, L, y-13*mm)
    c.setFont('S',6.5); c.drawRightString(R, y-2*mm, 'FICHA DE COMPENSAÇÃO'); c.drawRightString(R, y-6*mm, 'Autenticação mecânica')
    watermark(c, W, H); c.showPage(); c.save()
    gab[fname] = dict(tipo='Boleto bancário', emissor=benef, cnpj_emissor=b_cnpj, pagador=pagador, numero_documento=doc,
        data_emissao=emissao.strftime('%d/%m/%Y'), vencimento=venc.strftime('%d/%m/%Y'), valor_total=brl(valor),
        linha_digitavel=linha, codigo_barras=barra, banco='999 (banco fictício)', categoria=categoria)
    return path

# ---------- 5. NFS-e (PDF com cara de digitalizado) ----------
def nfse():
    prest = 'Contabilidade Modelo Assessoria ME'; p_cnpj,_ = cnpj('35609872')
    tom = 'Cliente Demonstração Serviços Ltda'; t_cnpj,_ = cnpj('63920154')
    valor = 60000; iss = round(valor*.02)
    path = '05-nfse.pdf'
    c = canvas.Canvas(path, pagesize=A4); W,H = A4; L = 14*mm; R = W-14*mm; cw = R-L; y = H-16*mm
    c.rect(L, y-24*mm, cw, 24*mm)
    c.setFont('SB',11); c.drawString(L+4*mm, y-8*mm, 'PREFEITURA MUNICIPAL DE CIDADE EXEMPLO')
    c.setFont('S',8); c.drawString(L+4*mm, y-13*mm, 'Secretaria Municipal da Fazenda (município fictício)')
    c.setFont('SB',10); c.drawString(L+4*mm, y-20*mm, 'NOTA FISCAL DE SERVIÇOS ELETRÔNICA - NFS-e')
    c.setFont('S',7); c.drawRightString(R-4*mm, y-7*mm, 'Número da nota'); c.setFont('SB',12); c.drawRightString(R-4*mm, y-12.5*mm, '00002931')
    c.setFont('S',7); c.drawRightString(R-4*mm, y-17*mm, 'Emissão: 22/12/2026 09:15:40'); c.drawRightString(R-4*mm, y-21*mm, 'Código de verificação: EXMP-7Q2K-91LD')
    y -= 30*mm
    def section(t, lines):
        nonlocal y
        c.setFillColor(HexColor('#dddddd')); c.rect(L, y-5*mm, cw, 5*mm, fill=1, stroke=1); c.setFillColor(black)
        c.setFont('SB',8); c.drawCentredString(W/2, y-3.7*mm, t); y -= 5*mm
        h = 5*mm*len(lines)+3*mm; c.rect(L, y-h, cw, h); c.setFont('S',8.2)
        for i,l in enumerate(lines): c.drawString(L+3*mm, y-5*mm-i*5*mm, l)
        y -= h+4*mm
    section('PRESTADOR DE SERVIÇOS', [f'Razão social: {prest}', f'CPF/CNPJ: {p_cnpj}     Inscrição municipal: 0.000.000-0', 'Endereço: Rua do Exemplo, 77 - Sala 12 - Centro - Cidade Exemplo/SP'])
    section('TOMADOR DE SERVIÇOS', [f'Razão social: {tom}', f'CPF/CNPJ: {t_cnpj}', 'Endereço: Av. dos Testes, 2000 - Sala 5 - Jardim Modelo - Cidade Exemplo/SP', 'E-mail: financeiro@exemplo.invalid'])
    section('DISCRIMINAÇÃO DOS SERVIÇOS', ['Honorários contábeis referentes à competência 12/2026:', '- escrituração fiscal e contábil;', '- apuração de impostos (Simples Nacional);', '- folha de pagamento (até 3 funcionários).', '', 'Vencimento: 05/01/2027 - pagamento via PIX ou transferência.', 'Documento fictício para demonstração. Sem valor fiscal.'])
    c.setFont('SB',8); c.drawString(L, y, 'VALOR TOTAL DA NOTA = '+brl(valor)); y -= 6*mm
    w4 = cw/4
    for i,(lb,v) in enumerate([('Valor dos serviços (R$)',num(valor)),('Deduções (R$)','0,00'),('Base de cálculo (R$)',num(valor)),('Alíquota ISS (%)','2,00')]):
        box(c, L+i*w4, y-9*mm, w4, 9*mm, lb, v, 9)
    y -= 9*mm
    for i,(lb,v) in enumerate([('Valor do ISS (R$)',num(iss)),('ISS retido','Não'),('Código do serviço','17.19 - Contabilidade'),('Valor líquido (R$)',num(valor))]):
        box(c, L+i*w4, y-9*mm, w4, 9*mm, lb, v, 8.5 if i==2 else 9, 'SB' if i==3 else 'S')
    y -= 16*mm; c.setFont('S',7)
    c.drawString(L, y, 'Esta NFS-e foi criada apenas para demonstrar um leitor automático de documentos fiscais. Todas as informações são fictícias.')
    watermark(c, W, H); c.showPage(); c.save()
    gab['05-nfse-contabilidade-digitalizada.jpg'] = dict(tipo='NFS-e', emissor=prest, cnpj_emissor=p_cnpj, tomador=tom, cnpj_tomador=t_cnpj,
        numero='2931', data_emissao='22/12/2026', valor_total=brl(valor), iss=brl(iss), vencimento='05/01/2027', categoria='Serviços contábeis')
    return path

if __name__ == "__main__":
    danfe()
    p2 = nfce()
    boleto_pdf('03-boleto-internet.pdf', 'NetModelo Telecom Ltda', '51284730', 'CLIENTE DEMONSTRAÇÃO SERVIÇOS LTDA', '63920154', '2026120577',
        dt.date(2026,12,20), dt.date(2027,1,10), 12990, '0001234567890012345678909',
        ['Plano empresarial 500 Mega - referência 12/2026.', 'Após o vencimento, multa de 2% e juros de 1% ao mês.', 'Não receber após 30 dias do vencimento.'],
        'NetModelo Telecom · Fatura de dezembro/2026', 'Internet e telefonia')
    p4 = boleto_pdf('04-boleto-condominio-foto.jpg', 'Condomínio Edifício Exemplo', '28471906', 'CLIENTE DEMONSTRAÇÃO SERVIÇOS LTDA', '63920154', 'COND-0126-512',
        dt.date(2026,12,15), dt.date(2027,1,5), 85000, '0001234560000098765432101',
        ['Taxa condominial - sala 512 - janeiro/2027.', 'Inclui fundo de reserva (R$ 50,00).', 'Após o vencimento, multa de 2% e juros de 0,033% ao dia.'],
        'Condomínio Edifício Exemplo · Taxa de janeiro/2027', 'Aluguel e condomínio')
    p5 = nfse()
    json.dump(dict(p2=p2, p4=p4, p5=p5), open('tmp_paths.json','w'))
    json.dump(gab, open(OUT+'gabarito.json','w'), ensure_ascii=False, indent=2)
    print(json.dumps(gab, ensure_ascii=False, indent=1))
