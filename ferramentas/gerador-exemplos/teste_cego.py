# Conjunto de teste "cego": documentos que o leitor não viu durante o ajuste das regras.
import json, datetime as dt, sys
sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import docs, photo
OUT = 'teste/documentos-novos/'
docs.OUT = OUT; docs.gab.clear()
docs.danfe(); docs.nfce(); docs.nfse()
pdf_b1 = docs.boleto_pdf('t3-boleto-energia.pdf', 'Energia Modelo Distribuidora S.A.', '73015926', 'CLIENTE DEMONSTRAÇÃO SERVIÇOS LTDA', '63920154',
    '4410029381', dt.date(2026, 12, 19), dt.date(2027, 1, 12), 31447, '1234500000000444455556661',
    ['Consumo de energia elétrica - 412 kWh - referência 12/2026.', 'Após o vencimento, multa de 2%.'], 'Energia Modelo · Conta de dezembro/2026', 'Energia e água')
pdf_b2 = docs.boleto_pdf('t4-boleto-consultoria-foto.jpg', 'Advocacia Exemplo Sociedade de Advogados', '19283746', 'CLIENTE DEMONSTRAÇÃO SERVIÇOS LTDA', '63920154',
    'HON-2026-118', dt.date(2026, 12, 22), dt.date(2027, 1, 15), 245000, '7777700001111122222333334',
    ['Honorários de assessoria jurídica - dezembro/2026.', 'Não receber após o vencimento.'], 'Advocacia Exemplo · Honorários', 'Serviços profissionais')
P = json.load(open('tmp_paths.json')) if False else None
# fotos e digitalizações em condições diferentes das do conjunto de ajuste
import os
photo.phone_photo(photo.render(OUT + '01-nfe-papelaria.pdf', 150), OUT + 't1-nfe-foto.jpg', bg=(60, 70, 80), angle=-3, persp=0.06)
photo.scanned(photo.render('02-nfce.pdf', 200), OUT + 't2-nfce-digitalizada.jpg')
photo.phone_photo(photo.render(pdf_b2, 160), OUT + 't4-boleto-consultoria-foto.jpg', bg=(150, 120, 90), angle=-5, persp=0.03)
photo.phone_photo(photo.render('05-nfse.pdf', 150), OUT + 't5-nfse-foto.jpg', bg=(200, 200, 205), angle=4, persp=0.05)
g = docs.gab
novo = {
  't1-nfe-foto.jpg': g['01-nfe-papelaria.pdf'],
  't2-nfce-digitalizada.jpg': g['02-nfce-restaurante-foto.jpg'],
  't3-boleto-energia.pdf': g['t3-boleto-energia.pdf'],
  't4-boleto-consultoria-foto.jpg': g['t4-boleto-consultoria-foto.jpg'],
  't5-nfse-foto.jpg': g['05-nfse-contabilidade-digitalizada.jpg'],
}
json.dump(novo, open(OUT + 'gabarito.json', 'w'), ensure_ascii=False, indent=2)
for f in os.listdir(OUT):
    if f.endswith('.png') or (f.endswith('.pdf') and not f.startswith('t3')): os.remove(OUT + f)
print(sorted(os.listdir(OUT)))
