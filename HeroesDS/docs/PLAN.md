# HeroesDS — plan

Fanowska gra w stylu Heroes of Might and Magic IV na LiteLua (DS/DSi), na oryginalnych
zasobach gry (tylko do użytku prywatnego — H1). Dwa tryby:
- **mapa kontynentu** — prowincje, miasta, armie (jak w Imperial Glory),
- **walka** — jak w H4: dolny ekran = mapa walki, górny = animowane starcie dwóch jednostek
  w przeciwległych narożnikach — **zmienione decyzją H5**: walka na polu bitwy z małymi
  sprite'ami, bez zbliżenia.

## Gdzie skończyliśmy (notka dla nowego czatu, 2026-12-15)

**Teraz: wersja HTML (`HeroesDS/html/`) — nie 1:1 z 3DS, robimy lepiej.** Po awarii dysku
(2.11) część pracy przepadła; odzysk opisany w `docs/DEVLOG.md` (wpis 2026-12-15), lista
utraconych commitów lokalnie w `_odzysk_2XI/UTRACONE_COMMITY.md` (poza repo).

- Uruchomienie: `cd HeroesDS && python -m http.server 8123 --bind 127.0.0.1`, potem
  `http://127.0.0.1:8123/html/` (mapa + świat i tury, `?rzut=3d` perspektywa, `?data=seed123`)
  i `/html/anim.html` (test animacji i dźwięków jednostek).
- Dane lokalne (nie na GitHub!): `html/data/` — mapa z `tools/make_m3.py`, jednostki z
  `tools/make_web_units.py` (sprajty + dźwięki z GOG `C:\gog\HoMM 4 Complete`).
- Gotowe: mapa 2D/3D (orto 30° jak H4, perspektywa jak Imperial Glory), świat i tury
  (`world/world.lua` przez fengari, most `html/game.lua`), panel PL, dyplomacja, AI;
  test jednostek: stany, pojedynek, strzał, śmierć, podejście, dźwięki.
- Animacje **1:1 z silnikiem** (`ref/homm4-mac`, CombatScreen/CombatRender/CombatDirector):
  prędkość 150, klatka = 100/(fps×150) s, idle z fazą id×0,37 s + fidget, dźwięk stanu na
  starcie, kroki w pętli niezależnej od klatek (tak też „rozjeżdża się” w oryginale —
  dźwięki nagrano pod 100). Decyzja Mańka: nie poprawiamy, zostaje jak w silniku.
- **Teren H4 w prawdziwym 3D (`html/teren.html`, `terrain.js`, `h4map.js`)**: mapy rysuje się
  w edytorze gry, `python tools/make_web_terrain.py <mapa.h4c> --watch` eksportuje je przy
  każdym zapisie, strona (`?mapa=<nazwa>`) odświeża się sama. Kamera H4 (1:1 z edytorem) albo
  perspektywa (B); nakładki: romby (G), kolizje jak w edytorze (K), heksy bitwy (H, szerokość
  do wyboru). Brak: mosty (woda pod mostem blokuje), animacje obiektów, poziom podziemi,
  własne malowanie (dobór masek przejść — kiedyś; kodu edytora nie ma ani w odzysku, ani w homm4-mac).
- **Europa 1700 (`html/index.html`, domyślnie; dawny wymyślony ląd: `?data=data`)**: 31 państw, 275 prowincji, 557 powiatów,
  pergamin jak dotąd, rzeki, ratusze z Kozaków jako stolice, przeprawy przez cieśniny (`links`), wojna północna od startu.
  Lista państw, prowincji, mórz i przepraw do poprawiania ręcznie: `scenarios/europa1700.txt`, potem
  `python -X utf8 tools/make_europe.py html/data/europa-zrodla --houses "C:/gog/Cossacks - Back To War"` (1,5 min).
  `html/europa/` i źródła są poza gitem; skąd je pobrać: `tools/europe_borders.py`. Granice: Cliopatria, CC BY 4.0 (podpis na
  stronie musi zostać). Brakuje: miast i fortec poza stolicami, flot, polskich tekstów wieści (są po angielsku), bitew pułkami
  z Kozaków (armie na razie z jednostek Heroes IV), nazw części powiatów („Rubież północna”).
- **Próba: pułki z Kozaków na heksach (`html/kozacy.html`)**, bez zasad: muszkieterzy, grenadierzy,
  pikinierzy (z oficerem i doboszem w pierwszym szeregu) i huzarzy; marsz po heksach, obrót, salwa z dymem,
  cios, werbel. Grafika i dźwięki z *Cossacks: Back to War* tylko lokalnie:
  `python -X utf8 tools/make_web_cossacks.py "C:/gog/Cossacks - Back To War"` (formaty GSC/GP/MD opisane
  w nagłówku skryptu). **Notka na następny czat (mapa państw, drzewa, teren, budynki nacji): `docs/COSSACKS.md`.** Jednostki mają 16 kierunków (`round` w `actor.json`, `roundWay` w `army.js`).
  Maniek: wygląda świetnie; chce flanek i kierunku ataku, heksów i ruchu swobodnego, drzew z Kozaków.
- **Prototyp pułku (`html/pulk.html`, logika `html/regiment.js`)**: 30 pikinierów jak w Total
  War, ruch swobodny bez siatki, kolizje = boxy zamkniętych pól; równy krok / lekko
  przesunięte, liczba, szereg, wielkość, tempo, pauza z rozkazami (spacja).
  Test: `node tests/regiment_test.js [html/data/maps/<mapa>.json]`.
- **Prototyp starcia (`html/starcie.html`, logika `html/battle.js`, wspólne `army.js`)**: pikinierzy
  kontra orkowie bez siatki; każdy żołnierz sam szuka przeciwnika, drugi szereg czeka na miejsce,
  cios trafia w klatce trafienia. Klik w ziemię = marsz (też wycofanie), klik w orka = atak.
  „Równi w walce” = te same liczby dla obu; wyłączone = liczby H4 (pikinierzy wygrywają bez strat).
  Test i równowaga: `node tests/battle_test.js [pikinierzy orkowie bitwy [even]]`.
- **Dwa tryby na tej samej stronie (`?tryb=tury`)**: na żywo z aktywną pauzą (pauza sama przy
  zetknięciu) i tury (`html/turns.js`: pułki na zmianę, zasięg ruchu, 2 ciosy na żołnierza,
  odwet raz na rundę, Czekaj, Broń się). Do 4 pułków na stronę, porównanie wyników w panelu.
- **Taktyka (`TACTICS` w `battle.js`)**: szarża po rozpędzie ×1,6 (pierwszy cios), stojące piki
  od przodu zatrzymują ją i same biją ×1,6, flanka ×1,5, tyły ×2, wysokość do ±30%.
- **Strzelcy (`html/shots.js`)**: kusznicy (zasięg 14, z góry do +35%) i topory orków (zasięg 6,5;
  dwa rzuty, potem szarża). Pocisk leci łukiem i trafia tego, kto stoi w miejscu upadku, też swojego;
  wzgórze po drodze zatrzymuje strzał. Strzelcy bez rozkazu strzelają sami, ale nie w zwarcie ze swoimi.
- **Morale (`MORALE` w `battle.js`)**: spada od strat, szarży, flanki, tyłów i ucieczki sąsiada; przy zerze
  pułk ucieka, raz może wrócić (40), inaczej schodzi z pola. Wygrywa strona, której ktoś jeszcze walczy.
- **Heksy (`?tryb=heksy`, `html/hexbattle.js`)**: pułk = heks, zwrot w jedną z 6 stron (3 heksy przodu,
  2 flanki, 1 tył), plansza 10×7 wycięta z mapy. Ruch 3; koszt terenu z instrukcji H4, s. 30 (skały i lawa 1,25, piach 1,5, śnieg 1,75, bagno 2; teren rodzimy i droga 1), las i stromizna +1, wejście przed
  front wroga zatrzymuje; szarża od 2 heksów; kusze 5, topory 2 heksy (z góry +1/+2); las osłania od
  pocisków; uderzony pułk obraca się do napastnika. Równowaga nieustawiona: ocenia Maniek.
- **Maniek wybrał heksy (15.12): „heksy najlepsze”.** Sterowanie: mysz w części heksa wybiera zwrot po ruchu
  albo stronę ataku, klik we własny heks obraca za darmo; Ruch/Atak/Strzał (R/A/S), Auto (T), kursory
  własne (SVG). Każdą stroną dowodzi gracz, komputer albo „komputer, broni się” (we wszystkich trybach).
- **Piaskownica (`html/piaskownica.html`, `html/creatures.js`)**: dwie armie po 1–4 pułki z 74 jednostek gry
  (ikony, opisy, umiejętności, liczby), liczby jednostek i zasady bitwy (`RULES`) do zmiany, zapis
  w `localStorage`; bitwa: `starcie.html?piaskownica=1&tryb=heksy|tury|zywo`. Umiejętność zielona = działa
  u nas (`ABILITY_WORKS`), szara = jeszcze nie. Dane: `tools/make_web_creatures.py` (dane, ikony, fanfary,
  muzyka), sprajty: `tools/make_web_units.py` — wszystko poza gitem.
- **Zionięcie** (smok, feniks, demosmok): nadmiar obrażeń przechodzi na sąsiadów w pułku; pułk na heksie za
  celem (swój też) dostaje tyle samo, odporni na ogień ½ / 0 — zasada z `MECHANICS.md` §12.4. Komputer ją zna.
- **Ikony z gry** (`html/data/icons/{ability,stat,morale,luck}`): umiejętności i liczby w piaskownicy, morale
  w podpowiedzi bitwy. W archiwum są też przyciski i kursory bitwy (`layers.button.combat.*`,
  `layers.cursor.combat.*`) — niewyciągnięte.
- **Miks zasad (`html/rules.js`, pomysł Mańka)**: siedem zasad (obrażenia, taktyka, strzał, odpowiedź na strzał,
  morale, szczęście, las i zasadzka), każda „nasza” albo z H4; gotowe zestawy „Nasze zasady” i „Heroes IV”, własne miksy
  zapisywane w `localStorage` (`heroesds.zasady`); bitwa bierze je przez `battle.useMix`. Wzory H4 zgodne co do
  punktu z `combat/*.lua` (`tests/test_rules_js.py`, 3000 przypadków). Przy „całym oddziale” podpowiedź mówi, ilu
  zginie. Poza H4 zostają: koszt terenu, zwrot pułku i zatrzymanie przed frontem wroga. Jeszcze nie ma:
  czarów, bohaterów i efektów po ciosie (trucizna, ogłuszenie, wampiryzm, hydra, cerber…).
- **Suwak „pól H4 na jeden heks”** (`HEXES.cells`, domyślnie 7, zestaw „Heroes IV” 4): dzieli naraz ruch i zasięgi
  z gry, więc wielkość heksa dobiera się jedną liczbą.
- **Widok taktyczny** (V albo kółko do końca): kamera orto z góry (`view.top`, `terrain.js`), pułki jako ikony,
  znaki lasu, trudnego terenu i wysokości. Na heksach ikona stoi na środku heksa, bez siatki ikony się rozsuwają.
- **Co się dzieje**: `battle.deeds` (kto, co, skąd, straty) → lista w panelu i słowa w pasku; pomoc pod H.
  `forecast()` liczy obrażenia, zabitych i odwet także przy zasadzie „każdy żołnierz osobno” (z pomiaru, ok. 9 na 10).
- **Mapy**: piaskownica ma wybór mapy (`html/data/maps/list.json`); `make_web_terrain.py <folder> --watch` pilnuje
  wszystkich `.h4c` w folderze. Mapa wąwozu Mańka: `h4cmp1`.
- **Pomysł: własny edytor terenu w przeglądarce** (malowanie z przejściami, rzeźbienie, obiekty) z zapisem we
  własnym formacie; zapis do `.h4c` ryzykowny (5 nieznanych bajtów na pole).
- **Bohater z gwardią** (`html/heroes.js`, `regiment.hero`; krok 1 z 3): stoi w środku pułku, nie liczy się do jego
  stanu. Wojownik bije (nadmiar przechodzi na następnego), łucznik strzela, choćby sam wśród pikinierów, mag na razie tylko
  dowodzi. Cios z boku, od tyłu albo z zasadzki w 20% trafia jego. Do 2 heksów własne pułki tracą 30% mniej morale
  i biją/strzelają o 2% za poziom mocniej. Bez gwardii albo przy życiu 0 ucieka z pola (`battle.gone`, dla kampanii),
  armia traci 20 morale. Wybór w piaskownicy (jeden na armię). Dane: `tools/make_web_heroes.py`, `make_web_units.py <Data> heroes`.
- **Czary** (tylko heksy): wszystkie 170 bitewnych z Heroes IV. `html/spelltable.js` to tabela, jedna linia na czar (koszt,
  siła, kogo dotyczy, co zostawia; opis pól w nagłówku), `html/spells.js` ją wykonuje, `html/spellwords.js` robi z niej polski
  opis. Mag zna czary swojej szkoły do poziomu biegłości (1 + połowa poziomu, najwyżej 5); bez mikstur i przedmiotów.
  Istoty czarujące: `MAGIC.creatures`. Rzut zastępuje ruch i atak, zasięg 6 heksów, wróg obok nie pozwala, punkty na całą bitwę.
  Trwające czary leżą w `regiment.charms` (Map: siła, tury, kto); liczby jednostki zawsze liczone od nowa z `r.plain` (`renumber`).
  Przywołani (`battle.recruit`, obrazki doczytują się w trakcie) ruszają w następnej rundzie. Komputer waży czary w `bestSpell`;
  nie używa teleportacji, przemieszczenia, męczennika, poświęcenia, piasków i dymu.
  Tą samą drogą działają umiejętności po ciosie (`riders`): trucizna, wampiryzm, ognista tarcza, osłabienie, starzenie, klątwa,
  ogłuszenie, oślepienie, zamrożenie, błyskawica; oraz regeneracja, lustro, odrodzenie feniksa.
  Dane i animacje: `tools/make_web_spells.py` (czary rysowane w grze kodem dostają podobny obrazek: `LIKE`).
  W piaskownicy: liczby każdego czaru (`box.spells`, zapis z miksem), czary każdego maga i istoty.
- **Karta bohatera** w piaskownicy jak karta jednostki: portret, opis, klasa, poziom, gwardia, liczby (`hero.numbers`), czary.
  W bitwie portret, życie i punkty czarów na pasku rozkazów.
- **Zostało z umiejętności**: hydra, cerber, pożeranie, oplątanie (modliszka), hipnoza (syrena), panika, kamienne spojrzenie,
  losowa klątwa, kradzież many, uderz i wróć, obszar cyklopa, teleport istot.
- **Odwet po zaskoczeniu** (`TACTICS.backFlank/backRear`): uderzony z boku oddaje ×0,75, od tyłu ×0,5 (suwaki).
- **Las i zasadzka** (`hexbattle.js`, zasada `ambush`): bandyci (przełącznik „kryje się w lesie”; od 15.12 tylko oni, decyzja Mańka) po turze skończonej w lesie bez wroga obok są niewidoczni
  (`hidden`; wróg zna tylko `last`, znak „?”). Cios albo strzał z ukrycia (`trap`): ×1,5, −15 morale, bez odwetu. Kto
  wejdzie obok ukrytych, odkrywa ich i staje, a oni zachowują zasadzkę na swoją najbliższą turę. Latający
  i 4. poziom się nie kryją. Komputer gra tak samo: nie widzi ukrytych, szuka tam, gdzie zniknęli, sam też czeka w lesie.
- **Obrót planszy co 60°** (Q / E, `turns`, `view.turn`), także z góry; sprajty mają 6 kierunków, więc pasują.
  Budynki to obrazki z jednej strony: po obrocie stoją przodem do kamery.
- **Drzewa, kłody i kamienie w lesie nie blokują** (`H4Map.soft`): przedtem na środku większości leśnych heksów stało
  drzewo i pułk nie mógł wejść. Las tylko kosztuje (2 pkt, w ruchu swobodnym tempo ×0,8). Drzewa przed pułkiem są
  półprzezroczyste (`fading`).
- **Dalej (Maniek)**: 7 pułków na stronę; własny edytor terenu; reszta umiejętności.
- **Odgłosy**: do wyboru jeden na oddział (domyślnie), każdy żołnierz albo bez. Gra nie ma pliku z ogólnym
  zgiełkiem bitwy (szukane po nazwach); są fanfary (początek, wygrana, przegrana) i 6 utworów (suwak).
- **Dwie wersje bitwy (Maniek, 15.12): heksy i ruch swobodny** — kod heksów zostaje; potem
  porównać walkę w turach i z aktywną pauzą.
- **Następny krok (wersja swobodna): heksy dalej: uwagi Mańka po grze, równowaga (30:30 blisko remisu, 30:40 wygrywają orkowie).** Pomysł na później: zmęczenie. Wersja z siatką: bitwa na heksach
  w HTML na tym terenie — `combat/*.lua` przez fengari (W.fight
  by_hand w korutynie: yield begin/ask/events/over), pole `battlefields/river.lua`,
  jednostki i dźwięki z `html/data/units`, ruch jak CombatDirector (prewalk/walk/postwalk).
- Potem: bohaterowie na koniach (adv_actor; zła nazwa `life_might_male` w eksporcie),
  teren wypukły, odtworzenie utraconych eksporterów.
- Zasady: commit + push po każdym kroku bez pytania; nigdy plików z gry (sprawdzaj
  `git diff --cached --name-only`); nie zapisywać nic w `F:\Drecovery`.

## Poprzednio (2026-11-01)

**Teraz: wersja na 3DS (H13) — mapa polityczna M3 w pełnym 3D.** Gra przechodzi z DS na
3DS XL (devkitPro: libctru, citro3d, citro2d; emulator Azahar w
`D:\Programowanie\azahar-windows-mxe-2127.0-alpha3\...\azahar.exe`). **Lua 5.4 z
`vendor/lua` wkompilowane jak na DS** (H13 rozstrzygnięte; logika gry — walka, `war.lua` —
przejdzie tą drogą). Konsola jeszcze nie dojechała: wszystko sprawdzone tylko w Azaharze.

**Równolegle: pole bitwy na 3DS** (`tests/3ds/battle`, notka: **`tests/3ds/battle/NEXT.md`**) —
turowa bitwa na heksach w 3D (wzgórza, lasy, oddziały rycerzy z Medieval II, dotyk na dolnym
ekranie). Z czasem połączy się z tą mapą prowincji (armie z mapy → bitwa → wynik na mapę);
najpierw trzeba dopracować rozgrywkę bitwy. Buildy obu trafiają do `3ds/builds/`.

**Wizja (2026-11-01):** wciągający miks Heroes i Imperial Glory, w którym **liczy się rozgrywka,
nie grafika** (stąd DS — ukochana konsola użytkownika; kocha planszówki). Zasady najpierw: papier
/ Tabletop Simulator, potem czysty Lua z testami; grafika jest tylko widokiem. Następny krok
przy bitwach: sesja projektowa i `DESIGN.md` (szczegóły: `tests/3ds/battle/NEXT.md`).

**Propozycja (2026-11-01, użytkownik: „super”): mapa w stylu M3 na DS (LiteLua).** Mapa M2 na DS
jest brzydka przez metodę (`isogrid`, kolory w narożnikach pól — kanciaste granice), nie przez
moc DS. Wygląd M3 siedzi w teksturze wypalanej na PC (`make_m3.py` + style), więc da się go
przenieść, nie 1:1, ale podobnie (szacunek: 8/10):
1. **Ta sama tekstura, kafle dla DS:** nowy eksport w `make_m3.py` — kafle 64×64, 8 bpp; na
   ekranie 256×192 ~12 kafli (~50 KB VRAM), doczytywane z karty przy przewijaniu (jak kafle 3DS).
2. **Kolory państw w palecie:** każdy kafel ma własną paletę, każda prowincja w kaflu (zwykle
   3–6) swój zakres ~40 odcieni papieru → zmiana właściciela, mgła wojny i pulsujące
   zaznaczenie to tylko przepisanie wpisów palety (bez przemalowywania obrazu).
3. **Poziomy szczegółów** jak na 3DS: osobne zestawy kafli daleko / średnio / blisko (powiaty).
4. Nazwy, armie, miasta w 2D na wierzchu (jak w M2). Nachylenie kamery (warstwa 3D LiteLua)
   dopiero w drugiej fazie; na start płasko, z góry, jak planszówka.
- Ograniczenia: mniej mapy naraz i mniej szczegółów → styl z grubszymi liniami i większymi
  napisami dla małej skali.
- **Do sprawdzenia najpierw (mały test):** czy LiteLua ma zmianę wpisów palety wczytanego
  obrazka (jeśli nie — małe API w C, nowa decyzja D-n w `docs/DECISIONS.md` LiteLua) i jak
  szybko DSi doczytuje kafle z karty przy szybkim przewijaniu.
- Kolejność: (1) jeden kafel stylu `leather` z kolorami państw w palecie, zmiana właściciela
  przyciskiem; (2) cała mapa z przewijaniem i doczytywaniem; (3) mgła, zaznaczenie, nazwy, armie.

**Jak to działa:**
- PC: `tools/make_m3.py` (ląd z `make_m2.generate`, ziarno 77) → `3ds/romfs/`:
  `map3d.bin` (regiony, powiaty, kształty do podświetlenia, granice prowincji jako paski),
  `overview.bin` + `tiles/<x>_<y>.bin` (tekstury 1024² z mipmapami, zlib; linie powiatów
  tylko na dokładnych poziomach, prowincji na średnich), `scenario.lua`. Granice: łańcuchy
  „noisy edges” wspólne dla sąsiadów (bez przecięć). Formaty: `docs/FORMATS.md`.
- 3DS (`3ds/source/main.c`): płaska mapa w 3D — przegląd całej mapy + do 6 kafli przy
  kamerze doczytywanych w wątku (kolory właścicieli przy wczytaniu); granice państw jako
  paski liczone z właścicieli; nazwy wg oddalenia (państwa / prowincje / powiaty,
  nachodzące pomijane); mgła wojny = tekstura 512² nad mapą (milisekundy, grafitowa);
  klikanie: piksel → powiat → prowincja (z bliska zaznacza powiat).
- **Styl (H14, M3k–M3x)**: `styles/*.lua` (`--style`; format w `docs/FORMATS.md`): `map`
  wypalane w tekstury (papier `plain`/`parchment`/`leather`/`image` — obraz z ComfyUI przez
  `tools/paperart.py`; kolory, `patterns` = linie wzorem, `rim`, `gamma`), `view` czyta 3DS
  (tło, `tint`, mgła, granice państw `border.show`, napisy, zaznaczenie `select`, ziarno
  `grain.bin` na GPU). **`sdmc:/3ds/heroes3d/style.lua` nadpisuje `view` bez budowania.**
  Decyzja użytkownika: przynależność tylko kolorami, granica prowincji w teksturze
  kreska-kropka i nie podświetlana; zaznaczenie = poświata mnożąca kolor prowincji, miękko
  gasnąca przed granicą (stencil), wolno pulsująca.
- **Edytor stylu na PC:** `python HeroesDS/tools/styler.py [--style styles/parchment.lua]
  [--sd E:/3ds/heroes3d/style.lua]` — przeglądarka: mapa z góry jak na 3DS, suwaki `view`,
  klik = zaznacz, kółko = zoom, przeciąganie = przesuw; zapis na SD Azahara
  (`%APPDATA%/Azahar/sdmc/3ds/heroes3d/style.lua`) albo do `styles/`. Nie pokazuje ziarna
  GPU ani pochylenia 3D.
- Scenariusz (`HeroesDS/scenarios/six-realms.lua`, `--scenario` / `--dump-scenario`):
  państwa (do 32), **państwa-miasta** (`city = true` — osobne państwa z kolorem i nazwą;
  logiki — relacji, pokojowego przejęcia z H12 — jeszcze nie ma), gracz, mgła,
  właściciele i nazwy prowincji, nazwy powiatów. Czytany na 3DS parserem LiteLua `ll_data.c`.

**Budowanie:** `HeroesDS\3ds\build.ps1 -tag <nazwa> -gen "<argumenty make_m3>"` (make
w msys2 devkitPro; `run` = Azahar). Każdy pomysł = osobny commit i osobny build w
`3ds/builds/heroes3d-<tag>.3dsx` (poza gitem; stare zostają do porównań). **Najnowsze:**
`m3x-leather-gentleselect` i `m3y-parchment-gentleselect` (`-gen "--tiles 2 --scenario
../scenarios/six-realms.lua --style ../styles/leather.lua"`). Duża mapa: `-gen "--size 144
--provinces 180 --tiles 4"` (284 regiony, 1059 powiatów, 16 kafli; ostatni build
`m3j-graphitefog-big4x4`, jeszcze bez stylów). Historia buildów i kroków: `docs/DEVLOG.md`.
Zrzut z Azahara: `3ds\azshot.ps1 -rom <.3dsx> -png <plik>` (bez `-cx/-cy`: klik myszą trafia
w inne okno, gdy użytkownik pracuje obok; zaznaczenie testujemy buildem z `selected`
ustawionym na chwilę w kodzie, np. 15 = Ornor).
**Sterowanie:** stuknięcie = prowincja (z bliska powiat), przeciąganie / gałka = przesuw,
L/R = kąt kamery, krzyżak góra/dół = zoom, X = mgła wł./wył., Y = widok następnego państwa.
**Testy:** `python -m unittest discover -s HeroesDS/tests` (`pip install mapbox-earcut`;
`test_make_m3.py`). **Na 3DS XL do zmierzenia:** czas wczytania kafla (Azahar 0,6–1,9 s),
wolna pamięć, płynność (linia statystyk na górnym ekranie).

**Następne kroki (propozycja, do wyboru z użytkownikiem):**
1. Pomysły z mapgen4 (`ref/redblob/`, spis `ref/redblob/README.md`; Apache 2.0 dozwolone —
   D61): rzeźba terenu w teksturze (cieniowanie wzgórz, kontury gór jak na starych mapach
   — artykuły elevation, oblique projection, outlines), rzeki (drzewa spływu; granice
   prowincji wzdłuż rzek), lepsze rozmieszczenie nazw (labels on maps), szlaki handlowe.
2. Ostra, gładka krawędź mgły bez kosztu (kontrast filtrowanej tekstury w texenv) —
   zaproponowane, nie zrobione. Styl dla dużej mapy 4x4 (buildy stylów są tylko 2x2).
3. Gra na mapie: pionki armii i miast (3D), logika państw-miast (H12), ruch w Lua.
4. Porządek pod inne platformy (Switch/PC/Android): rysowanie citro3d w jednym miejscu,
   reszta (dane, Lua) niezależna.

**Wcześniej (DS, tor M2 i walka) — szczegóły niżej.**

**Dziś: mapa przygody (tor M).** Format `.h4c` rozpracowany (teren, przejścia, drogi,
wysokość, poziomy, obiekty z obszarem i wejściami) — `docs/FORMATS.md`, narzędzia
`tools/h4map.py`, `h4mapview.py` (podgląd PNG), `h4objects.py` (obiekty, przechodniość),
testy `tests/test_h4map.py`. W LiteLua **D58**: `quad` i `isogrid` (teren z wysokością w C,
~260 pól w 2,4 ms; w Lua 42 ms). Kartridż **`carts/m1`** (`tools/make_m1.py`): cała mapa
`obiekty.h4c` (teren z cieniowaniem, światło dopasowane do edytora; obiekty w stylu
stworzeń `test2`, 4 bpp, cień w obrazku, wczytywane przy ekranie z budżetem LRU) —
**sprawdzone na DSi: płynnie, wygląd ok**. W melonDS wczytanie zamku ~62 ms (drzewo ~13 ms);
na DSi użytkownik nie widział przycięcia. Mapy testowe użytkownika (`*.h4c` w HeroesDS)
są poza repo. Dalej: sekcja „Później” niżej (bohaterowie na mapie, animacje obiektów,
koszty ruchu, wersje zapasowe modeli, malowanie terenu na DS).

**Mapa polityczna (M2, decyzja użytkownika: mapa przygody jak w Imperial Glory —
prowincje, nie pola).** `tools/make_m2.py` generuje z ziarna wymyślony ląd (`--seed 77
--coast 1` domyślnie: postrzępione wybrzeże), prowincje (relaksacja Lloyda, granice na
grzbietach), strefy morskie bez właściciela, sąsiedztwo, nazwy i 6 państw (frakcje H4;
wyspy przez morze). `--cart` robi `carts/m2` bez grafiki z gry: dwie siatki `isogrid`
(pergamin z kolorami państw i atramentowymi granicami / rzeźba terenu, A), kolory z PC,
przekolorowanie jednej prowincji w Lua. Armie, floty wojenne (do 2 stref, przewóz armii)
i statki handlowe (`src/war.lua`): ruch po prowincjach, zajmowanie, „bitwa” na razie
liczebnością, Y = koniec tury, przeciwnicy stoją. Sprawdzone w melonDS, wysłane na DSi.
Dalej (do ustalenia z użytkownikiem): bitwa → kartridż walki H4, ruch przeciwników,
widok militarny, powiększenie prowincji (budowle, kopalnie), handel (dochód).
Dotyk w m2 (D59): stuknięcie w punkcie dociśnięcia, przewijanie po ruchu o 5 px,
przekolorowanie ~30 ms zamiast 145 ms; w melonDS 8/8 stuknięć — na DSi do sprawdzenia
(też przeciąganie) — użytkownik: „zaznaczanie działa idealnie”. Kierunek gry: H12 (miks
IG + H4, kolejność prac w uzupełnieniu H12). Zrobione: pas morza, łączenie cienkich
prowincji, ~37 mniejszych stref morskich. Granice stref morskich ciemniejsze i grubsze, mocniejsze
zaznaczenie — na DSi ok (2026-10-27). Następny krok: zasoby i kopalnie z miniaturami
H4 (stolice z zamkami) i dochód co tydzień.
**M2 w 3D (2026-10-29):** X przełącza mapę płaską / 3D (warstwa 3D LiteLua D60: L/R obrót,
B zoom, mgła; nazwy i armie w 2D przez `project3d`, stuknięcia przez `pick3d`). Sprawdzone
w melonDS, wysłane na DSi. Pomysły na 3D: `docs/IDEAS_3D.md` w LiteLua.
Ściąga z reguł i AI Imperial Glory (do wglądu, wypakowane lokalnie w `ref/ImperialGlory/`):
`docs/IMPERIAL_GLORY.md` — na końcu propozycje dla AI przeciwników i bitwy automatycznej.

**Walka (stan z 2026-10-26):**

**Stan:** tor A (grafika) do H2 włącznie; tor B: C1 (mechanika), C2 (projekt walki,
`docs/COMBAT.md`, zaakceptowany) i **C3 (silnik walki w czystym Lua) zamknięte**.
`HeroesDS/combat/`: `num` (float32 jak oryginał), `rng`, `grid` (pole, droga, strefy
kontroli), `stats`, `damage`, `battle` (rundy, kolejka, akcje, zdarzenia, powtórki —
jedyne API dla ekranu), `magic` (rdzeń czarów), `abilities` (zdolności jako hooki),
`heroes` (bohater, artefakty, premie armii, `heroes.build`), `casting` (czary), `ai`
(przeciwnik komputerowy). Szczegóły i podział C3a–C3f: `COMBAT.md` §11. Decyzje H6–H10
(ekrany, dzielenie obrony, skala pola + lupa, zabity nie oddaje, reguły bohatera z opisów).

**C4b (bitwa na DS ze stubami grafiki) — zrobione.** Kartridż `carts/c4`
(`python HeroesDS/tools/make_c4.py`; wspólne kroki w `tools/cartkit.py`): `src/view.lua`
(skala 3/16, romby oddziałów z liczebnością, kropki zasięgu co 3 pola, droga i obrys celu),
`src/setup.lua` (armie testowe z ziarna jak w c4bench), `main.lua` (tura gracza: dotyk
oddziału wroga = atak / strzał z podglądem obrażeń i odwetu, dotyk ziemi = ruch na najbliższe
osiągalne miejsce, drugi dotyk lub A = wykonaj, B = anuluj; przyciski Cz(ekaj) / Ob(rona) po
lewej; komputer gra stroną 1 w korutynie z klepsydrą; Y = komputer gra też za gracza; górny
ekran: runda, aktywny oddział, wybór, kolejka, dziennik po polsku). Sprawdzone w melonDS:
podgląd, atak, ruch, autobitwa do końca.

**C4c (sterowanie i pokaz zdarzeń) — zrobione.** W `carts/c4`: lupa ×2 na L/R wokół
rysika / aktywnego oddziału (rysik przy krawędzi przewija; `view.set_camera`), krzyżak
przesuwa kursor, A dotyka w jego miejscu; Księga czarów (przycisk Ks po prawej, lista na
dolnym ekranie, cel wg `casting.aim`: oddział / pole / oba / dwa oddziały / oddział i
miejsce, podświetlone cele z `casting.check`, drugi dotyk = rzuć); zdarzenia pokazywane po
kolei (oddział idzie po drodze, liczby obrażeń / leczenia nad celem, krótkie pauzy).
Test `tests/c4_test.lua` (lupa, atrapy API LiteLua): tury gracza dotykiem, Magiczna Strzała
z Księgi, potem komputer kończy bitwę.

**Poprawki po teście na DSi (2026-10-26):** oddział stykający się z wrogiem atakuje z
miejsca (pole ataku = własne, gdy się da); dotyk ziemi już nigdy nie zatwierdza — rysik
można przeciągać, wybór idzie za nim; zatwierdza przycisk OK (prawy dolny róg) lub A,
a drugi dotyk tego samego wroga / celu czaru. Szczyt pamięci Lua w grze na DSi 1,57 MB
(wyniki `flood` po 2×41 KB czekają na GC) — pilnować.

**H3/H4 w C4 (2026-10-26):** grafika z gry na polu: `make_c4.py --gfx` (74 stwory + 2
bohaterów × wait/walk/melee/flinch/die × 8 kierunków, styl `test2` użytkownika, skala 3/16,
tło pola = kolor ziemi stylu), `--fx` (`tools/h4fx.py`: pociski `missile.*` wg tabeli
homm4-mac, 111 efektów `animation.spell.*` z kotwicą z pliku, 408 dźwięków jako WAV 8-bit
11 kHz, `data/actors.lua` — wysokości i pociski). Kartridż jako jeden `c4.lcart` (~17 MB,
bez kompresji). `src/sprites.lua` (leniwe wczytywanie, zwalnianie po ~10 s), `src/fx.lua`
(dźwięki). Pokaz: cios w klatce trafienia, pocisk leci do celu, efekt czaru nad celami,
dźwięki ciosu / strzału / wzdrygnięcia / śmierci / czaru (potwierdzone nagraniem wyjścia
melonDS, loopback `soundcard`); zabity gra tylko śmierć i znika.

**Menu walki testowej (tymczasowe):** `src/menu.lua` przed bitwą i po niej: dla każdej strony
bohater (brak / typ szkoła × rola — 17 modeli `hero.<szkoła>_<rola>_male`, poziom 1–30, do 6
artefaktów z 248) i do 6 oddziałów (stwór z listy 74, liczba krokiem 1/10/100); górny ekran:
statystyki stwora / działanie artefaktu; zapis w `save/army.txt`. `src/setup.lua`: typ
bohatera → umiejętności (rosną z poziomem) i czary szkoły; bitwa przez `heroes.build`
(premie armii, artefakty). Księga czarów przewijana (mag zna do ~40 czarów).

**Muzyka i drobiazgi (2026-10-26):** `make_c4.py --music` (OST z `homm4_ost/`, MP3 przez
`miniaudio`, MIT): Battle I i II jako `music/battle<n>.wav` (16-bit mono 16 kHz, ~17 MB,
`--music-all` = sześć), Win / Lose na koniec bitwy; głośność muzyki 0,6. Dźwięk chodu w
pętli podczas marszu. Liczebność nad głową, zaznaczenie = pulsujący `tint` (bez rombów),
cel ruchu = krzyżyk, zasięg = kropki na granicy, oddział zwraca się do celu ataku.

**Pliki z gry w historii — załatwione (2026-12-15):** dźwięki `carts/c4/sfx/*.wav` usunięte
z całej historii, repo na GitHubie założone od nowa (numery starszych commitów się zmieniły).
Pilnuje tego `tools/hooks/pre-commit` (włączyć raz: `git config core.hooksPath tools/hooks`).

**Następny krok:** dalsza gra na DSi i poprawki z rozgrywki; potem H3 (konwerter grafiki) i H4 (pole z prawdziwymi sprite'ami) — albo
decyzja o innym polu walki, jeśli sterowanie na drobnej siatce się nie sprawdzi.

**C4a (pomiar i przyspieszenie) — zrobione.** Kartridż `carts/c4bench`
(`python HeroesDS/tools/make_c4bench.py`: silnik + reguły bez opisów, wynik PC do
`data/pc.lua`, kopia na kartę melonDS; na DSi przez FTP). Szukanie drogi w C przez API
LiteLua `pathgrid` / `grid:flood` (D57), gdy jest (`grid.native`); Lua zostaje wzorcem (PC,
testy). melonDS (DS), 12 bitew komputer–komputer: szukanie 3,2 s → 37 ms, tura komputera
średnio 73 ms, najgorsza 0,6 s (diabeł z teleportem), najdłuższy kawałek bez `grid.tick`
0,19 s (jedno wywołanie C — klepsydra może lekko szarpnąć); C = Lua (0 różnic), 12/12 bitew =
PC bit w bit; pamięć Lua w bitwach do ~1,45 MB (śmieci przed GC). DSi (pierwsza wersja C):
szukanie 63 ms, tura 83 ms — DSi tylko ~25% szybsze od melonDS w trybie DS. Wczytanie: kod
0,65 s, reguły 0,36 s, kształt pola 0,6 s (raz). Przyspieszenia w Lua: `Field:fits` z sum
prefiksowych, koszty całkowite ×32, lot bez ponownego szukania, `attack_positions` / Iskry /
`free_spot` / teleport bez skanu całego pola po oddziałach, `Field:changed()` po zmianie pól.

**Przeczytaj najpierw:** `docs/DECISIONS.md` (H1–H10), `docs/COMBAT.md` (architektura walki, §11 — stan C3),
`docs/MECHANICS.md` (zasady walki 1:1, §1–14), `docs/DS_GRAPHICS.md` (pamięć wideo, style,
pomiary DSi), `docs/FORMATS.md`.

**Dane z gry** (lokalnie, poza repo — `Data/` i `extracted/` są w `.gitignore`):
- `python HeroesDS/tools/make_rules.py` → `extracted/rules/creatures.lua` (74 jednostki),
  `artifacts.lua` (248), `spells.lua` (193) — polskie nazwy (gra GOG po polsku, cp1250).
- Grafika: `tools/h4atlas.py --style test1` (styl użytkownika z `tools/styles.json`),
  `tools/style_tuner.py` (okno do strojenia stylu), `tools/h4d.py` (podgląd PNG).
- `ref/homm4-mac/` — klon Anbrose/homm4-mac (MIT): silnik H4 w Swifcie z adresami exe;
  źródło reguł. Jeśli brak: `git clone --depth 1 https://github.com/Anbrose/homm4-mac.git ref/homm4-mac`.
  Tylko czytamy (nie uruchamiamy pobranego kodu — blokada auto mode); tabele zbudowane
  w kodzie exe są już przeniesione do `tools/exe_tables.py` i `tools/creature_abilities.py`.

**Testy:** `python -m unittest discover -s HeroesDS/tests` (38 testów Pythona, w tym `test_combat`: 17 + 15 + 18 + 7 + 15 + 7 przypadków w Lua przez `lupa`; dane syntetyczne, `real_creatures` także na `extracted/rules/creatures.lua`, gdy jest).

**Konsola / emulator:** kartridże HeroesDS w `HeroesDS/carts/` (grafika generowana lokalnie);
melonDS: `tools/melon.py` (w skrypcie `tap 28 178` = Play w launcherze — klawisze bywają
gubione); DSi: FTP `192.168.1.86:5000` (DHCP — może się zmienić), `curl --ftp-create-dirs -T`
do `litelua/carts/<cart>/`, log `litelua/log.txt`.

**Styl pracy:** małe kroki — punkt = test na PC + lokalny commit + aktualizacja tej sekcji;
push od razu po commicie (bez pytania, nigdy plików z gry). Po polsku. Edycje z `\` tylko narzędziem Edit lub skryptem z Write
(heredoc w bashu psuje znaki ucieczki).

## Co już wiemy
- `heroes4.h4r` (600 MB) to główne zasoby: `actor_sequence` (11285 animacji),
  `adv_object` (2767), `combat_object` (1048), `sound` (990), `layers` (656, interfejs),
  `combat_actor` (139), `adv_actor` (137), `terrain`, `battlefield_preset_map`.
  `x2*.h4r`, `storm*.h4r`, `updates.h4r` — dodatki i poprawki (override: nowsze wersje).
- Animacje jednostki (np. `bandit`): mapa przygody = `actor_sequence.bandit.<anim>.<kier>`
  (stand, walk, prewalk, postwalk, attack, fidget; 8 kierunków); walka =
  `actor_sequence.bandit.combat.<anim>.<kier>` (base_frame, wait, fidget, walk, melee,
  melee_up, flinch, die, …; część tylko w 4 kierunkach ukośnych).
  `combat_actor.<x>` / `adv_actor.<x>` mówią, która sekwencja gra w którym z 8 kierunków
  — brakujący kierunek wskazuje najbliższy narysowany (bandit die: e → se), bez odbić.
- Czas klatek: fps z `combat_actor`/`adv_actor` (walka zwykle 9–10, wait 5; mapa 10).
- Klatki animacji bywają współdzielone: nazwa obrazu „frame 002 004” = obraz klatek 2 i 4
  (cienie tak samo: „shadow 002 004”). Klatki 8-bit z paletą ≤255 kolorów + alfa 4 bity,
  cienie 1 kolor + alfa. Pozycje na płótnie 800×600, origin zwykle (−361, −347).
- Rozmiary: bandyta na mapie ~52×45 px/klatka, w walce do ~205×173 (cały ruch ciosu),
  pojedyncza klatka ~120×100 → na DS trzeba skalować (H3).
- Źródła i licencje: H3 w `DECISIONS.md`.

## Punkty

### H0 — Fundament ✅
Folder w repo LuaDS (H1), wykluczenia w `.gitignore`, plan i decyzje.

### Tor A — grafika
- **H1 — Formaty ✅** Wynik: `docs/FORMATS.md`.
  - **H1a ✅** czytnik `.h4r` (gzip w środku, aliasy) + testy.
  - **H1b ✅** dekoder obrazów `.h4d` → PNG (klatki, cienie, alfa) + testy.
  - **H1c ✅** `combat_actor` / `adv_actor`: animacje, fps, kierunki, rozmiar, dystanse.
  - **H1d ✅** `docs/FORMATS.md` — opis formatów własnymi słowami.
- **H2 — Możliwości LiteLua ✅** (H2a analiza, H2b/H2c pomiary melonDS i DSi, trzy style, H2d tuner stylu → `docs/DS_GRAPHICS.md`; decyzje H4, H5) Sprite'y, palety, rozmiary tekstur, budżet VRAM/RAM na
  dwie duże animacje na górnym ekranie, ładowanie/zwalnianie w locie. Braki → osobny punkt
  w planie LiteLua (`docs/PLAN.md` w głównym repo).
- **H3 — Konwerter PC → LiteLua.** Profile: *mapa* (małe sprite'y, mało klatek) i *walka*
  (większe klatki, skala pod 256×192). Paleta, atlas klatek, meta `.lua` (animacje,
  kierunki, offsety, czasy).
- **H4 — Makieta pola bitwy (kartridż).** 14 oddziałów w stylu `test1`, animacje,
  dociąganie akcji, zaznaczanie celu (H5). (Wcześniej: zbliżenie dwóch jednostek — zrobione
  w H2b i porzucone.)

### Tor B — walka (bez grafiki)
- **C1 — Mechanika ✅** Wynik: `docs/MECHANICS.md` (C1a rdzeń, C1b-1 dane jednostek,
  C1b-2 zdolności, C1b-3 bohater i artefakty, C1c czary) + generator `tools/make_rules.py`.
- **C2 — Projekt systemu walki ✅** Wynik: `docs/COMBAT.md`, decyzje H6–H8.
- **C3 — Silnik walki w czystym Lua ✅** + testy na PC: C3a wzory i siatka, C3b bitwa i akcje,
  C3c zdolności, C3d bohater i artefakty, C3e czary, C3f prosty AI (`COMBAT.md` §11).
- **C4 — Podpięcie do kartridża** ze stubami grafiki (pole bitwy + ekran informacji, H5).

### Później
Tryb mapy kontynentu — osobny plan, gdy walka będzie stała. **Najpierw przeczytać
sekcję „Ważne na później: mapa przygody i teren” w `docs/FORMATS.md`** (teren 2.5D
z mapą wysokości, tekstury rombów, format `.h4c`, test z dwiema mapami z edytora).

Stan na 2026-10-27: **teren `.h4c` rozpracowany** — `tools/h4map.py` (czytnik: pola,
nakładki, drogi, wysokości, poziomy), `tools/h4mapview.py` (podgląd PNG z teksturami
gry, przejściami, drogami, wysokością i światłem), `tests/test_h4map.py`. **Teren na DS (M1) — działa w melonDS, na konsoli jeszcze nie:** kartridż `carts/m1`
(`python HeroesDS/tools/make_m1.py`: wycinek mapy, pola złożone na PC i „wyprostowane”
do kwadratów 16×16 z ramką, arkusz 256 kolorów ~62 KB, wysokości i jasność narożników)
rysowany przez `isogrid` z LiteLua (D58): ~260 pól w 2,4 ms (w Lua przez `quad` 42 ms).
Klawisze: rysik/krzyżak przewijanie, A wysokość, X światło, L/R skala pagórków, Y C/Lua.
Kolejność dalej:
0. ~~M1 na DSi~~ — zrobione: płynnie, cień 0,4 (B zmienia), skala wysokości 0,5.
   Obiekty w M1: styl stworzeń, jeden PNG na model, pamięć podręczna z budżetem (SELECT
   96/20 KB). Do zrobienia: animacje obiektów (klatki to małe kawałki na bazie — tanie),
   wersje zapasowe modeli (LOD) i licznik budżetu w edytorze na DS, ew. szybszy format
   niż PNG, jeśli duże modele zaczną przycinać.
1. (tylko do malowania na DS) automat przejść i kształty pędzli — test:
   mapa `pedzle.h4c` z czterema kropkami piasku na trawie, po jednej każdym pędzlem;
   do tego składanie kwadratów pola na DS (teren + nakładki przez maski) i podmiana
   klatki w pamięci wideo — potrzebny zapis pikseli do obrazka w LiteLua (nowe API);
2. **obiekty na mapie** — częściowo (2026-10-27, `obiekty.h4c`): pozycja, model, typ
   (`h4map.find_objects`), pola zajęte i wejścia z modelu (`tools/h4objects.py`), zgodne z
   podglądem blokad edytora. Zostało: bohaterowie (zapisani inaczej), dane miast/kopalń
   (garnizon), obrazki obiektów na mapie (podgląd PC i DS);
3. **przechodniość**: w pliku jej nie ma, liczymy z terenu (woda/rzeka blokuje, także
   pod drogą) i obiektów (pkt 2) — `h4objects.passability` (zablokowane / woda / pola
   wejścia); zostały koszty ruchu terenu i droga = tańszy ruch (bajt drogi pola).
