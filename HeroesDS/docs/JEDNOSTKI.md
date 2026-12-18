# Własne jednostki i budynki: ile ich trzeba i jak je robić

Notka na nowe okno (2026-12-18). Maniek kupił **Meshy Pro** (1167 kredytów 18.12, pobieranie bez limitu) i chce zastąpić
grafikę z Kozaków własnymi modelami („nasze jednostki są ładniejsze”). Claude ma wtyczkę Meshy (narzędzia `mcp__meshy__*`).

## Co już jest
- Pikinier, zrobiony 15.12: trzy obrazki z ChatGPT → bryła (lokalny Hunyuan3D, za darmo) → kolory z obrazków → marsz
  z Mixamo → 9 kierunków × 16 klatek × 4 kolory → pułk w `html/kozacy.html` („Nasi pikinierzy”).
- Skrypty i opis: `D:\Programowanie\VoxelAI\NOTATKA.md` (`zolnierz.py`, `sprajty.py`, `zolnierze/render_ruch.py`).
- Kopia na inny komputer: dysk USB `F:\Heroes-przenosiny` (bez ComfyUI; instrukcja `CZYTAJ-NAJPIERW.md`).

## Zasada, która tnie liczbę modeli
Jeden model na **krój munduru**, nie na państwo. Barwy państw nakłada program (jak czerwień → niebieski u pikiniera).
Stroje mają mieć duże jednolite plamy koloru, bo zlewają się przy 50 px. Na nowy krój trzeba nowego modelu, a na nowe barwy już nie.
Państwa 1700 (`scenarios/europa1700.txt`) dzielą się na 6 grup strojów:

| Grupa | Państwa |
|---|---|
| Zachodnia | Francja, Anglia, Holandia, Prusy, Saksonia, Bawaria, Austria, Dania, Szwecja, Sabaudia, Wenecja, Hiszpania, Portugalia, Szwajcaria, małe państwa Rzeszy i Włoch |
| Polsko-litewska | Rzeczpospolita |
| Rosyjska | Rosja |
| Osmańska | Turcja, Krym, Algier, Tunis, Maroko |
| Kozacka | Kozacy (Zaporoże), Kałmucy |
| Węgiersko-bałkańska | Mołdawia, Wołoszczyzna, Gruzja, powstańcy węgierscy |

## Szacunek: jednostki (modele postaci)

| Grupa | Modele | Ile |
|---|---|---|
| Zachodnia | muszkieter (fizylier), grenadier, oficer, dobosz, chorąży, dragon, kirasjer, kanonier; pikinier już jest (do scenariuszy przed 1700) | 8 |
| Polsko-litewska | husarz, pancerny, hajduk, dragon polski (można wziąć zachodniego) | 3–4 |
| Rosyjska | strzelec, żołnierz nowej armii Piotra (krój zachodni, zielony) | 1–2 |
| Osmańska | janczar, sipahi, Tatar (łucznik konny), azab albo korsarz | 3–4 |
| Kozacka | Kozak pieszy z samopałem, Kozak konny | 2 |
| Węgiersko-bałkańska | hajduk węgierski, huzar | 2 |
| Wspólne | koń ciężki, koń lekki, działo polowe, (moździerz) | 3–4 |
| Wodzowie | po jednym na grupę, konno (na mapę i do bitew) | 6 |

**Razem: około 28–32 modeli.** Na start, żeby zagrać pierwszą bitwę Polska kontra Szwecja albo Turcja, wystarczy **8–10**:
muszkieter, grenadier, oficer, dobosz, dragon, koń, działo, husarz, pancerny, janczar.

Do każdej postaci 4–6 ruchów: stanie, marsz, bieg albo szarża, atak (strzał lub cios), śmierć, ewentualnie przeładowanie.

## Szacunek: budynki

| Gdzie | Co | Ile |
|---|---|---|
| Mapa państw | stolica, miasto, twierdza, wieś w 7 stylach (zachodni, niemiecko-północny, polski, rosyjski, osmański, kozacki, śródziemnomorski) | ok. 28 |
| Mapa państw, wspólne | port, kopalnia, młyn, obóz wojskowy, most, latarnia | 6–8 |
| Pole bitwy | 2–3 domy w każdym stylu, kościół/cerkiew/meczet, płot, studnia, wiatrak, szaniec, mur, palisada | ok. 20–25 |

**Razem: około 55–60 budynków.** Na start: **10–12**, czyli stolica, miasto i twierdza w stylu polskim, zachodnim i osmańskim oraz port.
Budynki z Kozaków (220 sztuk) mogą tymczasowo zostać na mapie, dopóki nie ma naszych.

## Kredyty Meshy (ceny z wtyczki 18.12)
- Obrazek → model z teksturą: 30 kredytów. Sama bryła: 20. Bryła „smart topology” (lekka siatka do gry): 10, tekstura: 10.
- Szkielet (rig): 5. Jeden ruch: 3. Remesh: 5.
- Postać: ok. 30 (model) + 5 (szkielet) + 5 ruchów × 3 = **ok. 50**; z poprawkami ×1,5 = **ok. 75**.
  Z ruchami z Mixamo (za darmo, jak u pikiniera): **ok. 30–45**.
- Budynek: 30, z poprawkami **ok. 45**.
- Całość: 30 postaci × 45–75 = 1350–2250 i 60 budynków × 45 = 2700, razem **ok. 4000–5000 kredytów**.
  Start (10 postaci + 12 budynków): **ok. 1000**, czyli mniej więcej obecne konto.
- Oszczędzanie: budynki lokalnie (patrz niżej); ruchy można brać z Mixamo za darmo, z Meshy tam, gdzie Mixamo nie ma (koń).

## Decyzje Mańka (18.12)
- **Jednostki z Meshy**, bo gra ma być w prawdziwym 3D; sprajty z tych samych modeli najwyżej potem. Czyli modele lekkie,
  z porządną siatką do animacji (smart topology z budżetem ścianek) i szkieletem; liczy się wygląd z bliska, nie tylko
  przy 50 px. Hunyuan zostaje do porównań i rzeczy prostych.
- **Budynki: spróbować lokalnie.** Stoją, nie mają szkieletu ani ruchów. Droga jak u pikiniera: 3–4 rzuty z ChatGPT
  (przód, lewy, tył, prawy) → Hunyuan3D `mv` → kolory z obrazków (`koloruj_bryle.py`). Ryzyka: Hunyuan zaokrągla proste
  krawędzie i rogi dachów; dachu z góry nie ma na żadnym rzucie, więc może trzeba piątego obrazka „z góry” do kolorów;
  do gry 3D siatka musi być lekka. Najpierw próba na jednym budynku (np. polski ratusz) obok tego samego z Meshy.
  Jeśli wyjdzie, budynki są za darmo, a kredyty idą na postacie.

## Jak dalej (propozycja na nowe okno)
1. Ustalić z Mańkiem listę startową i kolejność (proponuję: muszkieter zachodni jako wzór dla reszty).
2. Pierwszą postać zrobić w Meshy (lekka siatka, szkielet, ruchy) i obejrzeć w 3D z bliska i z kamery gry;
   równolegle próba budynku lokalnie.
3. Zanim cokolwiek kosztuje kredyty: zapytać, którym modelem Meshy (wtyczka każe pytać i podać cenę).
4. Wynik do `VoxelAI\zolnierze\<nazwa>\`, dalej `sprajty.py` jak u pikiniera. Do muszkietera trzeba dopisać muszkiet
   i strzał w `render_ruch.py`; do jeźdźców: osadzenie jeźdźca na koniu.
5. Barwy państw: rozszerzyć przebarwianie w `zolnierz.py` z 4 kolorów drużyn na kolory mundurów państw z `europa1700.txt`.

## Styl: mapa świata jak makieta (decyzja Mańka 18.12)
Mapa ma przypominać makietę na stole, a nie zdjęcie. Wrażenie makiety robią trzy rzeczy:
1. **Modele:** przysadziste, uproszczone, „malowane” kolory; budynki jak model z gabloty (wzór: ratusz,
   `VoxelAI/wzorce/Miniaturowy renesansowy ratusz z wieżą zegarową.png`), jednostki jak figurki, drzewa jak z makiety
   kolejowej (kuliste korony na patyczkach).
2. **Teren:** trawa jak posypka, góry jak malowany gips, morze jak gładka żywica, krawędź mapy jak brzeg makiety.
3. **Kamera i światło:** tilt-shift (rozmycie bliskiego i dalekiego planu), miękkie ciepłe światło jak lampa nad stołem.

Stały dopisek do każdego promptu ChatGPT (budynki i jednostki):
```
Style: hand-painted tabletop miniature, like a museum diorama or model railway piece — slightly chunky simplified shapes, clean matte painted colours, soft warm light, no realism grit, no tiny noisy details.
```
**Wzór (decyzja 18.12): mapa jak w Imperial Glory**, czyli malowana mapa sztabowa na stole, a na niej figury.
Inspiracja wyglądem, bez kopiowania grafiki IG. Z tego wynika:
- Zostaje nasz pergamin z kolorami państw. Rzeźba terenu jest głównie **namalowana** (cieniowanie z danych wysokości
  w teksturze), najwyżej lekko wypukła. Granice to linie przerywane, morze jest ciemniejsze i gładkie.
- **Armia = figurka na okrągłej podstawce z flagą państwa.** Podstawkę i flagę robi program (walec i płachta
  w kolorze państwa), więc model żołnierza jest ten sam co do bitwy.
- **Budynki = małe modele stojące wprost na mapie**, bez własnej podstawki (do ustalenia: malowane jak ratusz
  czy jednolite, kremowe jak gipsowe modele w IG).
- Za brzegiem mapy stół i rekwizyty (zwoje, kałamarz, szabla) na ekranie startowym, nie w czasie gry.
