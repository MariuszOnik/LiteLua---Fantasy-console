# Kozacy (Cossacks: Back to War) — co odczytaliśmy i jak tego używać

Notka dla nowego czatu (2026-12-15). Gra Mańka: `C:/gog/Cossacks - Back To War` (GOG). **Nic z gry nie trafia
na GitHuba** (sprajty, dźwięki, wyciągnięte teksty); wynik eksportu leży w `html/data/`, które git pomija.

## Cel nowego czatu
Maniek (15.12), po obejrzeniu pułków na heksach („wygląda obłędnie fajnie”): **wrócić do dopracowania mapy
z Kozaków w warstwie z państwami**, czyli mapy strategicznej (prowincje, państwa, armie). Pomysły, które padły:
1. pułki z Kozaków w prawdziwej bitwie: flanka, tył, kierunek ataku, szarża, morale;
2. oba tryby: heksy oraz ruch swobodny z zasięgiem (bez heksów);
3. drzewa z Kozaków, bo są w skali do żołnierzy;
4. **budynki nacji jako stolice i miasta na mapie strategicznej** (Maniek: „świetnie by się nadawało”).

Od czego zacząć na mapie, ustalić z Mańkiem. Najpierw mały prototyp do oceny; wygląd ocenia on.

## Co już działa
- `html/kozacy.html` — próba: 6 pułków na heksach, marsz, obrót, salwa z dymem, cios, werbel. Bez zasad.
- `tools/make_web_cossacks.py "<gra>" [regex]` — 6 jednostek × 4 mundury i dźwięki → `html/data/units/koz_*`.
  Nowa jednostka: wpis w `UNITS` (plik `.MD` i animacje), mundur: wpis w `COLOURS`.
- `tools/cossacks_sheet.py "<gra>" list|sheet|get|buildings` — spis archiwum, obrazki `.GP` na jednym arkuszu, plik bez zmian.
  Wynik zapisywać poza repo.
- `html/army.js`: `loadUnit` rozumie `scale` (sprajt 2× mniejszy niż w Heroes IV) i `round` (16 kierunków:
  9 narysowanych, reszta w lustrze; `roundWay`). Uruchamiać pythona z `-X utf8`.

## Mapa strategiczna: co jest u nas
- `html/index.html`, `game.lua`, `world/world.lua` (przez fengari): prowincje, państwa, tury, dyplomacja, komputer;
  `?rzut=3d` perspektywa, `?data=seed123` inny świat. Mapę robi `tools/make_m3.py`. Opis w `PLAN.md`.
- Nie ma jeszcze połączenia z bitwami w przeglądarce (armia z mapy → `starcie.html` → straty na mapę).

## Co jest w grze
`ALL.GSC`: 5251 plików. Sprawdzone wzrokiem, chyba że napisano inaczej.

| Co | Gdzie | Uwagi |
|---|---|---|
| Jednostki | `*.MD` (opis, animacje) + `*.GP` (obrazki) | 355 opisów, też budynki, działa i statki |
| **Drzewa i zarośla** | `TREES.GP`, `TREELIST.LST` | 100 obrazków z cieniem: brzozy, dęby, sosny, świerki, suche, krzaki, pnie, palmy, trzciny |
| Kamienie, złoża | `STONES.GP`, `STONLIST.LST` | 16 kamieni, 3 złoża |
| **Tekstury ziemi** | `TILES3.BMP` | 256 × 2368, kafle 64 × 64, 148 sztuk: trawy, piach, skała, bruk, śnieg, woda |
| **Budynki** | `*.MD` z linią `BUILDING` + `*.GP` | **220 gotowych, wyciętych, z cieniem** (patrz niżej) |
| Ikony budynków | `<NACJA>_BLD.BMP` | 239 × 3060, jeden pod drugim, z brązowym tłem i ramką; do okien i menu |
| Nacje | `<NACJA>.NDS`, `NATIONS.LST` | tekst: jednostki i budynki nacji, koszty, ulepszenia (nazwy po rosyjsku łacinką) |
| Dym i ogień | `SMOKE1_1.GP`…, `DFIRE1_1.GP`, `OGON.GP` | obejrzany `SMOKE1_1`: 20 z 21 klatek, pierwsza ma nieznany rodzaj 63 |
| Kawałki terenu | `TERRAIN/PIECES/*.SMP, .LNK, .LST, .TERR` | generator map; **format nieodczytany** |
| Mapy | `*.m3d` w folderze gry | zaczynają się od `3DMP`; **format nieodczytany** |
| Podglądy map | `MAPS2/*.BMP` | 101 obrazków, 292 × 192 |

**Skala** (piksele gry): piechur ok. 50, jeździec z koniem ok. 60, drzewo 75–125, więc drzewo ma 1,5–2,5 człowieka.
Sprajty pułków rysujemy ×2 × wielkość; drzewa muszą dostać ten sam mnożnik. Drzewa z Heroes IV mają inną skalę.

## Budynki na mapę państw
`tools/cossacks_sheet.py "<gra>" buildings <folder> [regex]` zapisuje gotowe budynki jako przezroczyste PNG (200–500 px;
na mapę trzeba je zmniejszyć). Nazwa = rodzaj + nacja:
Budynki nacji w kolejności z `<NACJA>.NDS`: pierwszy to ratusz (u każdej inny: dobry na **stolicę**), drugi dom (wieś), dalej
zwykle młyn, skład, kopalnie, kuźnia, stajnia, świątynia, akademia, dyplomacja, koszary XVII i XVIII w. (często
zamek: dobre na miasto albo twierdzę), artyleria, rynek, mury, wieża, port. Nazwa z `.NDS` = linia `NAME` w pliku `.MD`.

| Nacja | Pliki |
|---|---|
| Austria | cau, dau, mel, skl1, sha, shafe, shaug, kuzau, konau, hraau, akaau, dipau, ka1au, ka2au, artau, rinn, tow, pore, most, kotel, urta, bgauz, bgauz2 |
| Bawaria | ceba, doba, mel, skl1, sha, shafe, shaug, kuzba, konba, hraba, akaba, dipba, ka1ba, ka2ba, artba, rinn, tow, pore, bgauz, bgauz2 |
| Dania | ceda, doda, mel, skl1, sha, shafe, shaug, kuzda, konda, hrada, akada, dipda, ka1da, ka2da, artda, rinn, tow, pore, bgauz, bgauz2 |
| Anglia | ceb, dob, mel, skl1, sha, shafe, shaug, kuzbr, konbr, hrabr, akabr, dipbr, kazbr, ka2br, artbr, rinn, tow, pore, bgauz, bgauz2 |
| Francja | cef2, dof2, mel, skl1, sha, shafe, shaug, kuzfr, konfr, notrdam, akafr, dipfr, kazfr, ka2fr, artfr, rinn, tow, pore, bgauz, bgauz2 |
| Prusy | evr, dpr, mel, skl1, sha, shafe, shaug, kuzge, konge, hrage, akage, dipge, ka1ge, ka2ge, artge, rinn, tow, pore, bgauz, bgauz2 |
| Holandia | ceh, eud, mel, skl1, sha, shafe, shaug, kuzho, konho, hraho, akaho, dipho, ka1ho, ka2ho, artho, rinn, tow, pore, bgauz, bgauz2 |
| Piemont | cep, dop, mel, skl2, sha, shafe, shaug, kuzpi, konpi, hrapi, akapi, dippi, kaive, ka2pi, artpi, rins, tow, pore, bgauz, bgauz2 |
| Polska | cpl, dpl, mel, skl3, sha, shafe, shaug, kuzpl, konpl, hrapl, akapl, dippl, ka1pl, ka2pl, artpl, rinn, tow, pore, bgauz, bgauz2 |
| Portugalia | cpo, dpo, mel, skl2, sha, shafe, shaug, kuzpo, konpo, hrapo, akapo, dippo, ka1po, ka2po, artpo, rins, tow, porpo, bgauz, bgauz2 |
| Rosja | rus, rud, meln2, skl3, sha, shafe, shaug, kuzru, kon, hra, akar, dipr, rst, ka2ru, artru, rinr, to2, porr, bgauz, bgauz2 |
| Saksonia | ces, dos, mel, skl1, sha, shafe, shaug, kuzsa, konsa, hrasa, akasa, dipsa, ka1sa, ka2sa, artsa, rinn, tow, pore, bgauz, bgauz2 |
| Hiszpania | cei, doi, mel, skl2, sha, shafe, shaug, kuzsp, konsp, hrasp, akasp, dipsp, ka1sp, ka2sp, artsp, rins, tow, pore, bgauz, bgauz2 |
| Szwecja | csw, dsw, mel, skl1, sha, shafe, shaug, kuzsv, konsv, hrasv, akasv, dipsv, ka1sv, ka2sv, artsv, rinn, tow, pore, bgauz, bgauz2 |
| Szwajcaria | swzcen, swzdom, mel, skl1, sha, shafe, shaug, swzkuz, swzkon, swzhra, swzaka, swzdip, swzk17, swzk18, swzart, rinn, tow, pore, bgauz, bgauz2 |
| Turcja | cet, dot, rit, skl4, sha, shafe, shaug, kut, met, mit, dipt, bat, kot, adet, to3, portuk, mt, bgauz, bgauz2 |
| Algier | cal, dal, rit, skl4, sha, shafe, shaug, kut, met, mit, dipt, bat, kot, adet, to3, portuk, mt, bgauz, bgauz2 |
| Ukraina | cur, ukd, meln2, skl3, sha, shafe, shaug, kuzu, konu, ceru, akau, dipu, rinr, uks, artu, poru, bgauz, bgauz2 |
| Wenecja | cev, dov, mel, skl2, sha, shafe, shaug, kuzve, konve, hrave, akave, dipve, ka1ve, ka2ve, artve, rins, tow, pore, bgauz, bgauz2 |
| Węgry | vngcen, vngdom, mel, skl1, sha, shafe, shaug, vngkuz, vngkon, vnghra, vngaka, vngdip, vngk17, vngk18, vngart, rinn, tow, pore, most, kotel, urta, bgauz, bgauz2 |

- `#BUILDLO_0…` to etapy budowy, drugi plik (`…DEZ`) to niszczenie. Rysunek z jednej strony, jak budynki Heroes IV.
- Nie czyta się 14 drobiazgów (studnie, skrzynie, namioty: rodzaje kawałków 38 i 39).
- Czerwono-różowe paski na murach to barwa gracza (rodzaj 1): da się nią pokazać, czyje jest miasto.

## Europa około 1700 zamiast wymyślonego lądu (zrobione 15.12: rok 1700, patrz `PLAN.md`)
Sprawdzone: `tools/europe_borders.py 1700 out.png <dane>` rysuje państwa na prawdziwym wybrzeżu z rzekami.
- **Granice państw**: Cliopatria (Seshat), CC BY 4.0: wolno używać i zmieniać, trzeba podać autorów, licencję i zmiany.
  Każdy rok osobno, więc można wybrać np. 1650 albo 1700. Granice są uproszczone.
- **Wybrzeże i rzeki**: Natural Earth, domena publiczna.
- **Prowincji nie ma w żadnych znalezionych wolnych danych.** Euratlas 1700 (Stanford) ma, ale jest zastrzeżony;
  `aourednik/historical-basemaps` jest na GPL-3.0: nie używać.
- Plan: własna lista 80–120 prowincji (nazwa, stolica, położenie), podział państwa wokół stolic z przyciąganiem do rzek
  (generator `make_m3.py` już dzieli prowincje na powiaty w ten sposób). Stare mapy z domeny publicznej służą do sprawdzania
  nazw i podziału, nie do automatycznego śledzenia konturów (zniekształcone, pełne napisów i kreskowania). Nazwy po polsku.
- Nacje z Kozaków a rok 1700: wprost są Austria (Habsburgowie), Bawaria, Dania, Anglia, Francja, Prusy (Brandenburgia),
  Holandia, Piemont (Sabaudia), Polska, Portugalia, Rosja, Hiszpania, Szwecja, Szwajcaria, Turcja, Wenecja i Ukraina (Zaporoże).
  **Dorysować trzeba** Saksonię (w danych razem z drobnymi państwami Rzeszy), Algier (pod Turcją) i Węgry (pod Habsburgami).
  Bez nacji w grze: drobne państwa Rzeszy, Toskania, Państwo Kościelne, Genua, Lotaryngia, Mołdawia, Wołoszczyzna, Krym:
  państwa neutralne, z budynkami od sąsiada.
- Nasz świat ma dziś 6 wymyślonych państw i 42 prowincje (`scenarios/six-realms.lua`); do sprawdzenia, czy `world/world.lua`
  i komputer udźwigną 20 państw i ok. 100 prowincji.

## Formaty
Pełny opis GSC i GP w nagłówku `tools/make_web_cossacks.py`. Na co uważać:
- **GSC**: nazwy i offsety jawne (offset zanegowany), dane części plików zaszyfrowane prostym XOR-em z kluczem z nagłówka.
- **GP**: obrazek = łańcuch kawałków; `next` liczy się od **pierwszego** kawałka, koniec to −1; tablica offsetów od bajtu 14.
  Rodzaj 1 = barwy mundurów (4 odcienie), 5 = cień, 2–4 = miękkie brzegi. Paleta: `AGEW_1.PAL`.
- **MD**: tekst; animacje to pary (plik, klatka), po 9 kierunków: 0 = twarzą do widza, 4 = w lewo, 8 = tyłem.
  Marsz to `#MOTION_L` + `#MOTION_R`, strzał `#PATTACK1` (unosi broń), `#ATTACK1`, `#UATTACK1` (opuszcza).
- Dźwięki: werbel `Baraban`, strzały `Mushket1–5`, piki, szable, rozkaz `OffComanda1`. Kopyta (`Kopyta1/2`) trwają
  ułamek sekundy: nie nadają się na tętent.

**Licencja:** format GP sprawdzony z opisem w fanowskim repozytorium `MisterCoderman/cossacks-1.52-platform`, które nie ma
licencji. Wzięte same fakty o formacie; kodu stamtąd **nie kopiować**.

## Flanki i ruch bez heksów: silnik już to ma
`html/battle.js` (`TACTICS`, `MORALE`), `hexbattle.js` i `turns.js` liczą flankę ×1,5, tyły ×2, szarżę ×1,6, piki od przodu,
wysokość, las, zasadzkę i morale. Tryby `starcie.html?tryb=heksy|tury|zywo`: heksy, tury z zasięgiem ruchu bez siatki, na żywo
z pauzą. Żeby wpuścić tam Kozaków, trzeba:
1. dodać im liczby (`html/creatures.js`, piaskownica) i sprajt `koz_*`;
2. przenieść z `kozacy.html` klasę `Company` (oficer i dobosz w pierwszym szeregu), dym i dźwięki;
3. dać muszkietom własne zasady (salwa całego pułku, długie przeładowanie, prosty tor zamiast łuku strzały);
4. sprawdzić liczbę ludzi w pułku i szerokość heksa: linia po trzy szeregi jest szersza niż nasze pułki.

## Własne jednostki w tym samym formacie

`data/units/nowy_<nazwa>_<drużyna>/` robi `VoxelAI/sprajty.py` (9 kierunków jak tu, obrazki 2x dokładniejsze, więc `scale` 1;
cień z góry, alfa 110). W `kozacy.html` rodzaj z polem `unit` bierze taki folder zamiast `koz_*`.
Ile modeli jednostek i budynków potrzeba, kredyty Meshy, plan: `docs/JEDNOSTKI.md`.
