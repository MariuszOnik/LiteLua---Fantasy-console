# LiteLua — instrukcje dla agenta

LiteLua to fantasy console w Lua 5.4 dla Nintendo DS/DSi (BlocksDS + Wonderful),
z kartridżami `.lcart` ładowanymi z karty SD i docelowo edytorami na samym DS.

## Zanim zaczniesz
1. Przeczytaj `docs/PLAN.md` — sekcja **„Gdzie skończyliśmy”** mówi, co robić dalej.
2. Decyzje i ich uzasadnienia są w `docs/DECISIONS.md`. Nie zmieniaj ich bez zgody użytkownika;
   nowe decyzje dopisuj tam jako kolejny wpis.
3. Użytkownik pisze po polsku — odpowiadaj po polsku. Kod i komentarze w kodzie po angielsku.

## Zasady pracy
- Praca idzie punktami z `docs/PLAN.md` (P0, P1, …). Po ukończeniu punktu:
  zbuduj, zaktualizuj `docs/PLAN.md` (status + „Gdzie skończyliśmy”), zrób lokalny commit
  `P<n>: <opis>`. Push na GitHub (`origin` =
  https://github.com/MariuszOnik/LiteLua---Fantasy-console) od razu po commicie, bez pytania; nigdy plików
  z oryginalnych gier (pilnuje `tools/hooks/pre-commit`; włączyć: `git config core.hooksPath tools/hooks`).
- Licencja projektu: zlib. **Nie kopiuj kodu z µLibrary** (licencja copyleft + zakaz użytku
  komercyjnego) ani z MicroLua (GPLv3). `ref/` zawiera je tylko do wglądu i jest poza repo.
- Zależności tylko na licencjach permisywnych (zlib/MIT/BSD/ISC/Apache 2.0/public domain).
  Kod z Apache 2.0 (np. mapgen4 z `ref/redblob/`, D61): w pliku informacja o autorze
  i licencji, oznaczenie zmian, tekst licencji (i NOTICE, jeśli jest) w repo.
- Zmiany w `vendor/lua` oznaczaj komentarzem `LiteLua` i dopisuj do `vendor/lua/LICENSE`.

## Budowanie
- Toolchain: Wonderful w `C:\msys64\opt\wonderful`, BlocksDS w `/opt/wonderful/thirdparty/blocksds/core`.
- Buduj przez PowerShell: `.\build.ps1` (albo `.\build.ps1 clean`). Wynik: `litelua.nds`
  + kopia `builds/litelua-P<n>.nds` dla bieżącego punktu planu (D16, stare buildy zostają).
- Make z Git Basha NIE działa (gcc kończy się kodem 127 — brak `libstdc++-6.dll`, konflikt runtime'ów msys).
- Test (D17): melonDS w `D:\Programowanie\melonDS-1.1-windows-x86_64`, karta SD emulatora =
  folder `D:\Programowanie\sdcard` (DLDI „Sync SD to folder”). `.\build.ps1` sam kopiuje tam
  ROM i tworzy `litelua\carts|lib|saves`; `.\build.ps1 run` uruchamia też melonDS.
  Na konsoli testujemy, gdy trzeba sprawdzić sprzęt — timing melonDS nie jest cykliczny,
  ostateczne pomiary wydajności tylko na konsoli.

## Struktura repo
- `source/` — kod silnika (C)
- `vendor/lua/` — Lua 5.4.8 (LUA_32BITS=1)
- `source/ll_data.c` — parser plików danych w składni Lua (`cart.lua`, `.lsong`; D38) — nic nie jest wykonywane
- `vendor/miniz/` — miniz 3.0.2 (MIT): ZIP (`.lcart`) i deflate, bez zmian (D21)
- `nitrofs/` — pliki wbudowane w ROM (`nitro:/`), np. `nitrofs/lib/` dla `require`,
  `nitrofs/system/<x>/` — kartridże systemowe (`sys.run("@x")`; edytor kodu `@code`, D43;
  launcher `@launcher`, D52), `nitrofs/lib/keyboard.lua` — klawiatura ekranowa obu
- `docs/` — plan, decyzje, `UX.md` (projekt aplikacji: ekrany, przepływ, przyciski,
  kartridże systemowe), `newCzatWorkflow.md` (jak zaczynać nowy czat), `LSONG.md`
  (specyfikacja formatu muzyki), `COMPOSING.md` (manual kompozytora), `IDEAS_3D.md` (pomysły na 3D: D60 i dalej)
- Testy dźwięku potwierdzamy nagraniem wyjścia audio melonDS (WASAPI loopback, D41) —
  same liczniki wysłanych poleceń nie dowodzą, że coś gra (lekcja z S0)
- `docs/api/*.lua` — dokumentacja API Lua (źródło dla edytora na DS i `docs/API.md`, D12);
  aktualizuj w każdym punkcie zmieniającym API, potem `python tools/apidoc.py`
- `assets/` — zasoby generowane do podglądu/edycji (np. `font6x8.png` z `tools/make_font.py`)
- `examples/carts/` — przykładowe gry (np. `starcatch`, `runedeck` — karciany roguelike, grafika z AI przez `tools/cardart.py` + ComfyUI); `build.ps1` kopiuje je na kartę emulatora
- `examples/songs/` — przykładowe utwory `.lsong` (D36, `docs/LSONG.md`)
- `tools/` — skrypty PC (Python): `litelua.py` (`pack` → `.lcart`, `song check|convert|render` — D36, reszta w P9), `lsong.py` (format `.lsong`), `midi.py` + `midi_import.py` (import MIDI, D37), `apidoc.py`, `make_font.py` (font 6×8), `make_tiles.py` (grafika testowa map), `tiledmap.py` (Tiled → mapa, `litelua.py map`, D50), `melon.py` (sterowanie melonDS w testach: klawisze, dotyk, zrzuty)
- `tests/carts/` — kartridże testowe (`bench` — benchmark VM, D19; `files` — piaskownica, D20; `sound` — P7; `song` — utwory `.lsong` na żywo, D41; `edit` — edytor kodu; `map` — mapy kafelkowe, D50; `oop` — pomiar klas/middleclass, D54; `army3d` — warstwa 3D i żołnierze, D60); `build.ps1` kopiuje je na kartę emulatora
- `tests/3ds/army/` — test na 3DS (citro3d): maszerujący żołnierze 3D z Imperial Glory (morph);
  model robi lokalnie `make_army.py` (zasoby gry poza repo), `build.ps1 run` → Azahar
- `tests/3ds/battle/` — prototyp bitwy na 3DS: mapa heksów na wzgórzach, drzewa, oddziały rycerzy
  z Medieval II (`../army/make_knight.py`: postój/galop/szarża, odchudzone `optimize.py`);
  **notka dla nowego czatu: `tests/3ds/battle/NEXT.md`** (łączy się z mapą prowincji HeroesDS)
- `docs/GAME_TOOLS.md` — czytniki plików Imperial Glory i Medieval II (`tools/gameformats/`; dane gier poza repo) i
  eksportery dla 3DS: jak działają, jak ich używać
- `tests/tools/` — testy narzędzi PC: `python -m unittest discover -s tests/tools`
  (też edytor `@code` i launcher z atrapami API — wymaga pakietu `lupa`, inaczej pominięty)
- `HeroesDS/` — gra w stylu Heroes IV (własny `docs/PLAN.md`, `docs/DECISIONS.md` — decyzje H<n>,
  `docs/DEVLOG.md` — dziennik prac, nowy wpis na górze);
  `HeroesDS/3ds/` — wersja na 3DS (devkitPro, citro3d, Lua 5.4 z `vendor/lua`; `3ds\build.ps1`,
  buildy w `3ds/builds/`, emulator Azahar), mapa z `HeroesDS/tools/make_m3.py`, scenariusze
  w `HeroesDS/scenarios/`;
  zasoby oryginalnej gry tylko lokalnie (`.gitignore`), testy: `python -m unittest discover -s HeroesDS/tests`
- `README.md` — manual użytkownika (po angielsku, D15); aktualizuj w każdym punkcie, który
  zmienia coś widocznego dla twórców gier
- `.claude/commands/punkt.md` — komenda `/punkt`: cykl jednego punktu planu
- `ref/` — sklonowane projekty referencyjne (MicroLua, µLibrary, libnds, maxmod, libxm7; `ref/redblob/` —
  mapgen4 i artykuły Red Blob Games, spis w `ref/redblob/README.md`), ignorowane przez git
