# Symulator żółwia

Relaksacyjna gra 3D w przeglądarce z kamerą trzecioosobową. Wybierasz jeden z trzech gatunków i zwiedzasz jego własną mapę: wyspę wulkaniczną na Galapagos, polski staw leśny ze starorzeczem albo zatopiony las cyprysowy w Ameryce Północnej.

## Uruchomienie

Wymagany Node.js 20.19 lub nowszy i przeglądarka z WebGL 2.

```bash
npm install
npm run dev      # wersja deweloperska, adres pojawi się w terminalu
npm run build    # kompilacja produkcyjna do folderu dist/
npm run preview  # podgląd skompilowanej wersji
```

Po instalacji zależności gra nie pobiera niczego z sieci. Modele, tekstury i dźwięki powstają w kodzie, a kroje pisma są częścią kompilacji. Folder `dist/` trzeba otwierać przez serwer HTTP (np. `npm run preview`), nie bezpośrednio z dysku.

## Sterowanie

| Klawisz | Działanie |
| --- | --- |
| W / S, strzałki góra / dół | ruch do przodu / do tyłu |
| A / D, strzałki lewo / prawo | skręt (w menu: wybór gatunku) |
| E | jedzenie, wejście do schronienia i wyjście z niego |
| Shift (przytrzymanie) | obrona gatunku |
| Prawy przycisk myszy + ruch, kółko | obrót kamery, przybliżenie |
| P | pauza |
| M | dźwięk |
| Esc | koniec wyprawy, powrót do menu |
| F3 | panel debug, a w nim F6 (pogoda) i F7 (zmierzch) |

| Gatunek | Klawisze dodatkowe | Shift |
| --- | --- | --- |
| Żółw słoniowy | lewy przycisk myszy je | chowa się w skorupie |
| Żółw błotny | Spacja w górę, C w dół | w wodzie nurkuje i ukrywa się w mule, na lądzie i pniu chowa się w pancerz |
| Żółw jaszczurowaty | Spacja kłapie: poluje i odstrasza wydrę (aligatora nie) | przywiera do dna lub błota |

## Zasady

- Porcja pokarmu daje 10 punktów (w Ameryce 15) i odrasta po 30 s. Cel dnia to 15 porcji.
- Ryby, raki, żaby i kijanki są płochliwe. Dobrze widzą z przodu i z boków, od tyłu dopiero z bliska. Nad zaniepokojonym zwierzęciem pojawia się wykrzyknik: po niecałej sekundzie ucieka, chyba że żółw się zatrzyma w porę. Powolny ruch i muł na skorupie pomagają się zakraść, a każda kolejna ucieczka jest krótsza.
- Ukleja, okoń, sum, rak i żaba dają 5 punktów więcej.
- Drapieżnik ostrzega przez 3 s, potem atakuje raz. Shift w chwili ataku lub wyjście z zasięgu chroni wynik, trafienie zabiera 10 punktów.
- Doba to 135 s dnia, 45 s zmierzchu i 10 s nocy. Nocą poza schronieniem tracisz 2 punkty co 2,5 s.
- O zmierzchu strzałka prowadzi do najbliższej kryjówki, oznaczonej księżycem z listkiem. Trzeba wejść klawiszem E.
- Pogoda zmienia się co 60 s, niezależnie od pory dnia.

## Jakość obrazu

Domyślnie gra sama obniża jakość (rozdzielczość, cienie, zasięg roślinności, odbicia), gdy średnia spada poniżej 38 FPS. W menu i w pauzie można wybrać stały poziom. Poziom „Wysoka” dodaje cieniowanie zakamarków (AO) i delikatną poświatę.

## Budowa projektu

| Ścieżka | Zawartość |
| --- | --- |
| `src/config.js` | wszystkie wartości balansu i opisy gatunków |
| `src/main.js` | jedna pętla animacji, przełączanie menu i wyprawy, pauza, jakość |
| `src/core/` | sterowanie, kamera, niebo, woda, materiały, tekstury, efekty |
| `src/game/` | wyprawa, gracz, pokarm, płochliwość zdobyczy, drapieżniki, fauna, doba i pogoda |
| `src/maps/` | trzy mapy, kolizje i kryjówki |
| `src/models/` | żółwie, zwierzęta i rośliny |
| `src/ui/`, `src/audio/` | menu, HUD, style, synteza dźwięku |
| `tests/` | test przebiegu gry i podgląd modeli |

## Testy

```bash
npm run build
npm run test:e2e
```

Test uruchamia skompilowaną grę w zainstalowanym Chrome lub Edge. Pojedynczą część uruchamia np. `node tests/e2e.mjs polska` (`galapagos`, `polska`, `ameryka`, `system`). Inną przeglądarkę wskazuje zmienna środowiskowa `CHROME`.
