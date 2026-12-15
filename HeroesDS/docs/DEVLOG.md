# HeroesDS — dziennik prac

Krótko, co zrobiliśmy danego dnia i co z tego wyszło. Szczegóły: `git log`, plan i stan
w `PLAN.md` („Gdzie skończyliśmy”), decyzje w `DECISIONS.md`, formaty w `FORMATS.md`.
Nowy wpis na górze.

## 2026-12-15 — własna jednostka na heksach

Pierwszy pułk bez grafiki z gier: pikinierzy (`html/kozacy.html`, „Nasi pikinierzy”). Droga: trzy obrazki z ChatGPT →
bryła Hunyuan3D → kolory → marsz z Mixamo → 9 kierunków i 4 kolory. Skrypty poza repo: `D:\Programowanie\VoxelAI`
(`zolnierz.py`, `sprajty.py`, opis w `NOTATKA.md`). Na razie marsz i stanie; brak ciosu i śmierci. Bez tych sprajtów
strona działa jak dawniej (muszkieterzy).

## 2026-12-15 — Europa w roku 1700

- Mapa strategiczna to teraz prawdziwa Europa w dawnej oprawie starego pergaminu: granice z otwartych danych, własny podział na
  275 prowincji wokół ich stolic, powiaty od nazw miast, rzeki, ratusze nacji z Kozaków.
- Naprawione: początkowe wojny i wrogość ze scenariusza nie docierały do zasad (`toLua` zapisywał numery jako napisy).
- 15 tur samego komputera: Dania, Szwecja i Rosja biją się o Skandynawię; tura trwa ok. 0,1 s.

## 2026-12-15 — Pułki z Kozaków na heksach (próba)

- Odczytane pliki *Cossacks: Back to War* (archiwum, sprajty, opisy animacji): 6 jednostek w 4 mundurach
  i dźwięki. Opis formatów sprawdzony z fanowskim repozytorium bez licencji: wzięte same fakty, żadnego kodu.
- `html/kozacy.html`: pułki w liniach po trzy szeregi chodzą po heksach, obracają się i strzelają salwą; bez zasad.
- `docs/COSSACKS.md`: spis tego, co jest w plikach gry (100 drzew, 148 tekstur ziemi, budynki nacji), i plan dalej;
  `tools/cossacks_sheet.py` do przeglądania.
- Nie ma tętentu koni: nagrania kopyt w grze trwają ułamek sekundy.

## 2026-12-15 — Piaskownica z jednostkami z gry

- Dane 74 jednostek i 79 umiejętności (polskie nazwy i opisy), 71 ikon, fanfary i muzyka bitwy wyciągnięte
  z gry (`tools/make_web_creatures.py`); bez ikony: katapulta i dwie jednostki z dodatków.
- `html/piaskownica.html`: skład armii, liczby jednostek, zasady bitwy. Silnik bitwy dostał szybkość i ruch
  jednostki, latanie, brak ucieczki, brak odwetu, podwójny cios/strzał, duże sylwetki.
- Miks zasad: nasze albo z Heroes IV, każda osobno, z zapisem pod nazwą; prognoza obrażeń i strat.
- Kroki pułków znów słychać (były ciche, gdy szedł jeden z kilku).
- Zionięcie smoka na heksach (także pułk za celem), płomienie, ostrzeżenie o ogniu po swoich; ikony
  umiejętności, liczb i morale z gry w piaskownicy i bitwie.
- Odgłosy: jeden na oddział albo każdy żołnierz, do porównania.
- Suwak wielkości heksa (pola H4 na heks), widok taktyczny z góry, wybór mapy, pierwsza bitwa w wąwozie Mańka.
- Ukrycie w lesie i zasadzki, z komputerem, który też się kryje; wybór mapy w panelu bitwy.
- Czary z animacjami i dźwiękami z gry: sześć u bohatera maga, własne u magów, dżinów i innych; komputer też czaruje.
- Słabszy odwet po ciosie z boku i od tyłu (Maniek: odwet zabił 14 orków, atak od tyłu 4). 30 orków szarżujących
  od tyłu na 30 pikinierów traci średnio 10 zamiast 17.
- Bohater z gwardią na jednym heksie: 305 bohaterów z portretami z gry, dowodzenie, rany z boku i od tyłu,
  ucieczka z pola, gdy padnie gwardia.
- Koszty terenu z instrukcji Heroes IV (s. 30), na rodzimym terenie i drodze bez kary. W lesie kryją się już tylko
  bandyci, osłona przed pociskami została. Muzyka końca grała w kółko (`told` nadpisywał silnik); kula ognia mniejsza.
- Wszystkie 170 czarów bitewnych z Heroes IV (tabela `spelltable.js`), z przywołaniami, wskrzeszaniem, hipnozą i czarami
  grupowymi; liczby czarów i listy czarów magów do zmiany w piaskownicy; bohater ma własną kartę jak jednostki.
  Przy okazji ożyły umiejętności po ciosie (trucizna, wampiryzm, ogłuszenie…).
- `tests/spells_test.js`: każdy czar rzucony w małej bitwie. `Regiment.update` liczy przepychanie tylko z bliskimi:
  `battle_test.js` 2:27 → 1:32.
- Obrót planszy co 60°; przez las da się przejść (uwaga Mańka: drzewa blokowały heksy), drzewa przed pułkiem bledną.
- Kronika ruchów, prognoza obrażeń i odwetu, pomoc (H). Orkowie komputera rzucają toporkami: wcześniej atak
  wręcz zawsze wygrywał w ocenie, bo chodzą dalej, niż rzucają.

## 2026-12-15 — Odzysk po awarii dysku + mapa w HTML

- Dysk z repo padł; repo odtworzone z GitHuba (stan 03.11). Przepadły lokalne, niewypchnięte
  commity z 01–02.11 (H16–H20f). Ich opisy: `_odzysk_2XI/UTRACONE_COMMITY.md` (poza gitem).
- Z buildów na Odinie (Azahar/sdmc, `heroes3d-m3z-*`, `heroes3d-h20`) wyciągnięty romfs:
  `world/world.lua`, `combat/hex.lua`, `combat/board.lua` i reszta `combat/` — sprawdzone
  hashami gita (stan 02.11 14:51; poprawki h20b–f przepadły). Z luźnych obiektów gita:
  `prop.v.pica`, `battlefields/river.lua`, mapy `.h4c`, `tests/test_world.py`.
- Przepadły: nowy `3ds/source/main.c` (jest wersja z 01.11) i `battle.c/.h`, `ECONOMY.md`,
  `DESIGN.md`, eksportery `make_battle3ds.py`, `make_pawns3ds.py`, `make_ui3ds.py`, `h4ui.py`,
  `tests/world_test.lua` i testy hex. Build h20 działa w Azaharze — to wzór do odtworzenia.
- `make_m3.py` (seed 77) daje pliki identyczne co do bajta z h20: generator map jest cały.
- **`html/`**: mapa polityczna w przeglądarce z tych samych plików co 3DS (`map3d.bin`,
  kafle HT01, `scenario.lua`, `style.lua`): kolory właścicieli, mgła, wybór powiatu
  i prowincji. Dane w `html/data/` (romfs buildu) i `html/seed*/` (`make_m3.py --out`),
  poza gitem; `?data=seed123` = inna mapa.
- **Świat i tury w HTML**: `world/world.lua` i `combat/*.lua` bez zmian w przeglądarce przez
  fengari (Lua w JS, MIT, `html/vendor/`; liczby 32-bitowe jak na 3DS), most `html/game.lua`
  (stan jako JSON). 15 tur AI z bitwą: wynik identyczny z Lua 5.4 (lupa). Sąsiedztwo
  powiatów i ich środki liczy `html/world.js` z tekstury numerów (jak main.c w m3z-pawn6).
  Start bohatera Order i skarbiec zgodne ze zrzutem h20 z Azahara. Tarcze zamiast sprajtów.
  `world.lua`: sąsiedzi w `W.ai_diplomacy` w stałej kolejności (było `pairs` po zbiorze —
  wybór wojny AI mógł wyjść inaczej na różnych maszynach).
  Serwer: `python -m http.server` w `HeroesDS/`, strona `/html/`.
- **Mapa w 3D** (`html/gl3d.js`, WebGL): płaszczyzna z teksturą 2048 px (mipmapy, filtr
  anizotropowy), kamera nad mapą — B: rzut H4 (orto, 30°, domyślny) / perspektywa jak
  w Imperial Glory (przy zbliżeniu niżej i bardziej pochylona), prawy przycisk albo Q/E:
  obrót, N: północ, kółko: zoom do kursora, przeciąganie trzyma punkt mapy pod kursorem.
  Nazwy, tarcze bohaterów (na drzewcach) i trasy AI rzutowane na warstwę 2D; klik i marsz
  przez promień do płaszczyzny. `?rzut=3d` — start w perspektywie.
- **Teren H4 w 3D** (`html/teren.html`): siatka z wysokości mapy `.h4c`, warstwy pola (teren,
  przejścia przez maski, drogi) składa GPU w kolejności z pliku — zmiana pola nie wymaga
  nowego obrazka. Rzut H4 = kamera 45°/30° bez perspektywy (pole 64×32 px, jednostka
  wysokości 1 px). Obiekt = obrazek zwrócony do kamery, cień rozłożony na ziemi. Heks bierze
  rodzaj z 7 punktów (środek liczony podwójnie): połowa wagi wody / blokady = zamknięty.
  Kolizje zgodne ze zrzutem edytora (`test.h4c`: jezioro, kopalnia).
- **Starcie** (`html/starcie.html`, `battle.js`): 30 pikinierów i 40 orków, swobodna walka,
  polegli zostają na polu, dźwięki ciosów. Na liczbach H4 pikinierzy nie tracą nikogo nawet
  ze 120 orkami, stąd przełącznik „równi w walce” (30:30 zostaje ok. 16, przy 30:60 wygrywają orkowie).
- **Tury kontra aktywna pauza** (`starcie.html`, `turns.js`), do 4 pułków na stronę, i taktyka:
  rozpęd, flanka, tyły, wysokość, piki kontra szarża. Podpowiedź pod myszą pokazuje, ile da atak.
- **Strzelcy i morale** w starciu: kusznicy, topory orków, ostrzał własnych, ucieczka i powrót pułku.
- **Starcie na heksach** (trzeci tryb `starcie.html`): te same pułki, taktyka, strzelcy i morale.
- **Flaga i punkty trasy** rozjeżdżały się z ruchem przy powiększeniu przeglądarki innym niż 100%:
  brak `view.dpr` w `terrain.js`, warstwa 2D bez skali i czyszczona tylko częściowo.
- **Pułk** (`html/regiment.js`): droga A* po siatce połówek pól z odstępem od boxów, kolumna
  nie szersza niż najwęższe miejsce, szyk rozwijany na końcu; żołnierz odcięty od swojego
  miejsca szuka własnej drogi; wolniej pod górę, na skałach i w bagnie. Żołnierz ma głębię
  stojącej postaci (wzgórze zasłania tylko nogi), cień leży na ziemi. Sprajty mają 6 kierunków.
- **Jednostki z gry w przeglądarce**: `tools/make_web_units.py` (GOG Data -> `html/data/units/`,
  poza gitem): każdy stan (`wait`, `fidget`, `pre/walk/postwalk`, `melee` (+`_up`, `_down`),
  `ranged`, `flinch`, `die`) w 6 kierunkach heksów, pełna alfa, cienie, atlas PNG +
  `actor.json` (fps, klatka trafienia), dźwięki `sound.<aktor>.<stan>.h4d` -> WAV (15 B
  nagłówka: bity, kanały, 22050 Hz, rozmiar; dalej PCM). 19 jednostek armii, 104 MB.
  `html/anim.html`: test — stany z dźwiękiem, pojedynek (cios na klatce trafienia, potem
  wzdrygnięcie albo śmierć), podejście z zapętlonym krokiem. Czasy jak w homm4-mac
  (`CombatPlayback`/`CombatScreen`): klatka = 100 / (fps × 150) s.
  Szarpnięcie w pętli spoczynku: w danych gry ostatnia klatka `wait` to poza pierwszej
  (u 15 z 19 jednostek, np. „frame 1 7”), więc pętla pokazuje ją dwa razy pod rząd —
  homm4-mac tak samo. Eksport oznacza to (`seam`), strona pomija tę klatkę („płynna
  pętla”); suwak prędkości jak opcja gry (150 = domyślnie), każdy oddział z własną fazą.
  **Dźwięki gry są zrobione pod prędkość 100, nie 150**: nagranie kroków trwa dokładnie
  jedną pętlę chodu przy 1/fps na klatkę (u większości 1,50× pętli przy 150), a najgłośniejszy
  moment ciosu wypada na klatce trafienia przy 100 (krasnolud 0,30/0,32 s, ork 0,67/0,70 s).
  Zostajemy jednak przy silniku 1:1: prędkość 150 (jak heroes4.exe, 0xa7564c), dźwięk chodu
  w pętli niezależnej od klatek (startLoop) — tak samo „rozjeżdża się” w oryginale.

## 2026-11-03 — Glyph test: bitwa C4 bez sprajtów (HTML/JS)

- **`glyphtest/index.html`**: prototyp w przeglądarce, jak wyglądałaby bitwa narysowana
  wyłącznie prymitywami (bitmapy 8×8 w kodzie albo litery), z animacjami i czarami z kodu
  oraz licznikiem kosztu na klatkę. Geometria jak w `grid.lua` / `view.lua`. Następny krok,
  jeśli się sprawdzi: moduł z API `sprites.lua` dla carta C4.
- **Cart `carts/g1`**: ta sama bitwa w Lua dla LiteLua (bitmapy uruchamiane jako ciągi
  `rectfill`, licznik `sys.stats` na górze). Wybór celu dwoma dotknięciami (znacznik, potem
  drugi dotyk albo A; B anuluje), bo przypadkowe dotknięcie od razu ruszało oddział.
- **Dźwięk** (`tools/make_g1_sound.py`): 11 efektów chip syntetyzowanych w Pythonie do WAV
  i marsz bitewny d-moll + dżingle w `.lsong`; w HTML te same efekty i podgląd muzyki.

## 2026-11-01 — Wygląd mapy 3DS: style, pergamin, skóra, granice jak w Imperial Glory (M3k–M3x)

- **`style.lua`** (H14): kolory i wygląd mapy w pliku stylu zamiast w kodzie. `map` —
  wypalane w tekstury (`make_m3.py --style`), `view` — czyta 3DS; kopia na karcie
  `sdmc:/3ds/heroes3d/style.lua` nadpisuje `view` bez budowania.
- **Trzy podejścia do papieru**, każde jako build: pergamin z kodu (plamy, włókna, spalona
  krawędź — `m3l`), obraz z ComfyUI/SDXL (`tools/paperart.py`, `styles/parchment.png` —
  `m3n`), ziarno nakładane na GPU (`grain.bin`, drugi stopień texenv — `m3o`). Do tego
  skóra (pory, zmarszczki — `m3m`). Użytkownikowi podobają się wszystkie; ulubiona skóra,
  rozjaśniona polem `gamma` (`m3p` 1,35 → `m3q` 1,6) i jaśniejszą mgłą.
- **Granice:** najpierw linie wzorem na GPU (kreska-kropka, przerywany obrys zaznaczenia —
  `m3r`/`m3s`). Użytkownik poprawił kierunek: przynależność pokazują kolory, granica
  prowincji jest w teksturze (kreska-kropka, `map.patterns`) i nie jest podświetlana
  (`m3t`/`m3u`).
- **Zaznaczenie:** poświata trzymająca się z dala od granicy (stencil, `m3v`/`m3w`), potem
  mnożąca kolor prowincji, miękko gasnąca przy granicy i wolno pulsująca (`m3x`/`m3y`).
- **Edytor stylu na PC** `tools/styler.py`: mapa z góry jak na 3DS, suwaki, zoom, zapis
  na SD. Przy okazji: listy sąsiadów w `map3d.bin` są po **id** regionów (indeks = id + 1,
  indeks 0 to neutralna wysepka) — 3DS zamienia je dobrze, podgląd na początku nie.
- **Lekcje:** zrzuty z Azahara skryptem `3ds/azshot.ps1`; klikanie myszą w okno emulatora
  trafiało w VS Code użytkownika — nie klikamy automatycznie, zaznaczenie testujemy buildem
  z `selected` ustawionym na chwilę w kodzie. Skrypty edycji z `\3`, `\b` w napisach Pythona
  psują ścieżki Windows — ścieżki z ukośnikami albo `chr(92)`.
- Najnowsze buildy: `m3x-leather-gentleselect`, `m3y-parchment-gentleselect`.
