# Impostor V4

Otwórz [grę słowną](index.html) albo [Time Impostor](time.html). Do gry wystarcza katalog
`v4` bez podkatalogu `tests`. Można go umieścić na hostingu statycznym. Gra nie wymaga
instalacji, kompilacji, konta ani serwera aplikacji. Jeśli fonty z Google Fonts są
niedostępne, przeglądarka użyje czcionki systemowej.

## Rozgrywka

1. Wybierz ustawienia i liczbę osób od 3 do 12. Podaj kolejność przekazywania telefonu.
   Powrót do ustawień przed zatwierdzeniem zachowuje wpisane imiona.
2. Przy pierwszym rozdaniu każdy wpisuje własny nick. Przytrzymanie przycisku przez
   900 ms pokazuje sekret. Czas liczy się od naciśnięcia. Działają też Spacja i Enter.
3. Puść przycisk i przeczytaj sekret. Przekazanie telefonu wymaga osobnego naciśnięcia
   „Ukryj i podaj dalej”. Przerwanie gestu, schowanie karty
   i utrata fokusu nie przesuwają kolejki. Po powrocie sekret trzeba odsłonić ponownie.
4. W grze słownej po ostatniej osobie gra pokazuje wcześniej wylosowanego rozpoczynającego.
   W kolejnej rundzie każdy znów ma równą szansę. W Time zamiast losowania pojawia się stoper.
5. Gracze rozstrzygają wynik. W lobby wybierz „Nowa gra” lub w Time „Zakończ rundę”.
   „Tak” daje po punkcie impostorom, „Nie” pozostałym uczestnikom rundy.
   Jeżeli wszyscy byli impostorami, za „Tak” każdy dostaje punkt, za „Nie” nikt.
   „Anuluj” zamyka pytanie i zachowuje rundę.

| Ustawienie | Losowanie impostorów |
| --- | --- |
| Default | Jeden w 87% rozdań, dwóch w 8%, wszyscy w 5% |
| 1 lub 2 | Wybrana stała liczba |
| 2+ | Każda liczba od 2 do liczby graczy pomniejszonej o 1 ma równą szansę |

W trybie słownym impostor widzi kategorię, podpowiedź albo tylko informację o roli.
Przy „Brak” można wyłączyć „Impostor zna swoją rolę”. Wtedy impostorzy dostaną jedno
wspólne alternatywne hasło z tej samej kategorii. Ich ekran wygląda jak ekran innych
graczy. W tym wariancie przy rozliczaniu rundy można wybrać „Pokaż role po głosowaniu”,
aby sprawdzić oba hasła i osoby z rozegranej rundy. Podgląd nie przyznaje punktów.
Zamknięcie pytania lub utrata fokusu usuwa jego treść.

## Hasła i awatary

Baza zawiera 420 unikalnych haseł. Zestawy można łączyć.

| Zestaw | Liczba haseł |
| --- | ---: |
| Standardowe | 142 |
| Państwa | 84 |
| Zwierzęta | 42 |
| Jedzenie | 40 |
| Przedmioty | 40 |
| Miejsca | 36 |
| Wakacje | 36 |

Losowanie odbywa się wśród dostępnych haseł z zaznaczonych zestawów. Każdy wpis
ma pola `word`, `category` i `hint`. Powtórki głównego hasła są blokowane do wyczerpania
wybranej puli. Nowy cykl zachowuje historię pozostałych zestawów i omija ostatnie
hasło, jeżeli istnieje alternatywa. Hasła alternatywne nie zużywają puli głównej.

Gra dobiera awatar według imienia z kolejności, a następnie nicku. Po odsłonięciu
sekretu nadal widać przejście do następnego gracza. Starsze zapisy z włączonym
Beach działają ze zwykłymi awatarami. Role, hasła i kolejność pozostają bez zmian.

## Zapis i wznowienie

| Wersja | Gra słowna | Time |
| --- | --- | --- |
| V4 | `impostorParty_v4` | `timeImpostor_v4` |
| Kopia V4 | `impostorParty_v4_backup` | `timeImpostor_v4_backup` |
| V3, tylko odczyt | `impostorParty_v3` | `timeImpostor_v3` |

- Gra sprawdza poprawność stanu przed zapisem. Po udanym zapisie aktualizuje osobną
  kopię w `localStorage`. Przy wczytywaniu uzupełnia brakującą kopię poprawnej gry V4.
  Gdy głównego zapisu brakuje lub jest uszkodzony, gra odzyskuje ostatnią poprawną
  kopię, próbuje naprawić główny zapis i wyświetla komunikat. Sekret pozostaje zakryty.
  Wyczyszczenie danych witryny usuwa obie kopie. Nie ma synchronizacji między urządzeniami.
- Bez zapisu i kopii V4 przycisk „Kontynuuj poprzednią grę” potrafi wznowić poprawny zapis V3.
  Dopiero wybór kontynuacji tworzy kopię V4. Wycofane zestawy Custom i Absurd są
  pomijane w przyszłych losowaniach. Jeżeli nie pozostał żaden zestaw, włączają się
  Standardowe. Już rozdane hasła pozostają takie same.
- Przy braku odpowiedniej sesji dostępny jest opcjonalny import graczy, punktów,
  zgodnej historii i ustawień z `impostorParty_v10`. Po imporcie z V2 pierwsze
  rozdanie pomija pytanie o poprzedni wynik.
- Skład rundy jest zapisany osobno od listy graczy na kolejne rozdanie. Kolejność,
  nicki i edycja składu nie przenoszą punktów między osobami. Nowy gracz nie dostaje
  punktu za poprzednią rundę. Osoba usunięta przestaje być na liście wyników.
- Ustawienia i wyzerowanie statystyk lub historii wymagają zapisania zmian.
  Wynik i następne rozdanie powstają w jednej operacji. Błąd losowania nie zmienia
  wyniku. Ponowne zatwierdzenie rozliczonej rundy nie nalicza kolejnych punktów.
- Nowa gra z menu resetuje punkty i skład, zachowuje historię haseł lub czasów.
  Jeżeli istnieje poprzednia sesja, gra przed jej zastąpieniem poprosi o potwierdzenie.

Zapis jest lokalny dla profilu przeglądarki i adresu strony, w tym protokołu, domeny
i portu. Wersje uruchamiane bezpośrednio z plików mogą mieć oddzielną pamięć.
Do przenoszenia zapisów najlepiej udostępnić V3 i V4 pod tym samym adresem witryny.
Błąd zapisu wyświetla ostrzeżenie. Gra działa w pamięci i po nieudanym zapisie
ponawia próbę przy następnej zmianie. Do tego czasu odświeżenie grozi utratą postępu.

Prowadź rozgrywkę w jednej karcie. Gra sprawdza aktualność zapisu przed zmianami
i po powrocie do karty. Po zmianie w drugiej karcie zamyka stary formularz i ukrywa
sekret. Pamięć lokalna nie zapewnia blokady równoczesnych zapisów ani ochrony
przed celowym odczytem ról narzędziami deweloperskimi.

## Struktura

| Plik | Odpowiedzialność |
| --- | --- |
| `game-core.js` | Reguły wspólne, hasła, rozliczenie, walidacja i migracja |
| `time-core.js` | Zakres czasu, podpowiedzi, historia i walidacja trybu Time |
| `session.js` | Dostęp do pamięci, obsługa błędów i zmian w innych kartach |
| `impostor.js` | Ekrany obu gier, edycja, przekazanie telefonu, animacja startu |
| `time.js` | Formularz czasu i stoper |
| `impostor.css`, `time.css` | Sylwestrowa kolorystyka, neonowe przyciski i układ ekranów |
| `words/`, `avatars/` | Lokalne zasoby gry |

## Motyw sylwestrowy

Menu, karty i miniatury graczy korzystają z jednego lokalnego [tła WebP](avatars/party-night.webp).
Kolory oraz zmienną `--avatar-backdrop` znajdziesz na początku [impostor.css](impostor.css).

<details>
<summary>Prompt do wygenerowania tła we wbudowanym narzędziu ImageGen</summary>

Square 1:1 cinematic New Year's Eve party night background artwork for a polished playful mobile party game, sleek stylized 3D animated-feature environment with realistic glitter, luminous atmospheric depth and rich dark color. Full-bleed view from a high rooftop overlooking a distant party city skyline at midnight, with electric purple spires and a few warm glowing windows in the lowest 22% of the image. Deep, almost black aubergine-violet sky. Two spectacular carefully defined fireworks bloom off center, magenta and champagne pink with bright little spark trails at x=20% y=29%, and a smaller icy turquoise burst at x=84% y=52%. Upper right, a slightly cropped prominent suspended reflective disco mirror ball, sparkling with individual faceted cyan, violet and pink square mirrors, occupying about a quarter of the width. A few curled metallic ribbons and drifting shiny confetti flakes along edges, tiny points of light and purple smoke for depth. Leave the middle column of the image dark and uncluttered for a game logo or character that will be added later. Strong silhouettes, saturated neon on a very dark violet base, sophisticated lighting with subtle bloom, distinct legible forms even at phone size. No characters, no people, no text, no numbers, no typography, no logo, no UI elements, no border or frame, no illustration of a screen.

</details>

### Logo i ikona

Oba tryby korzystają z [logo PNG](impostor_logo_party_color.png) i [ikony 180 × 180](impostor_icon_party_180.png).
Dostępna jest również [ikona w pełnej rozdzielczości](impostor_icon_party.png).
Oryginalne pliki pozostały bez zmian. Kolory są częścią nowych grafik.

<details>
<summary>Prompty do edycji oryginalnego logo i ikony we wbudowanym narzędziu ImageGen</summary>

**Logo** (`impostor_logo.png`)

Edit the supplied game logo with a strict palette replacement. Reproduce this complete, very wide horizontal wordmark reading exactly “IMPOSTOR” in one line with original silhouette, spacing, fat rounded 3D letters and short dark extruded lower edges. Maintain the original image 4.14:1 aspect ratio and original narrow transparent margins. Show all the letters entirely, from the I at left to the final R at right. All lime-green letters should instead have bright saturated neon violet front faces #B56AFF, subtly lighter lilac along the top, deep purple sides #7530C9 and very dark plum keyline. Preserve the glossy soft bevels and narrow highlights. Keep the first O symbol a chunky ring of precisely FIVE glossy beveled pieces around its circular center hole. Exact new colors by position: top segment bright neon lavender violet #B56AFF, upper-right segment bubblegum pink #FF69BB in place of orange, lower-right segment deep hot pink #F22A8C, lower-left segment saturated royal purple #873CFF, left segment slightly darker electric cyan-blue #19B9EE. Keep the rounded dark plum outlines, small gaps, highlights and dimensional shading on every piece. No greens, yellows or oranges anywhere. The second O is a regular solid violet letter O. No extra ornaments or glow outside the letter edges. Transparent PNG with a genuine alpha channel, including all holes. No ground, no color backdrop or checkerboard, no other writing, no decorations.

**Drugi etap edycji logo** (`impostor_logo_party.png`)

A precise localized recolor of this supplied transparent PNG logo. Keep the wide 3:1 transparent canvas and the existing IMPOSTOR wordmark exactly as drawn, all eight letters on ONE line with the full I and R visible, original typeface, spacing, scale, silhouettes, positions, proportions, violet 3D bevels, extruded edges and lighting. Keep the design pixel faithful to the source. Edit ONLY the colors of the FIVE glossy wedge faces in the small round segmented ring that serves as the FIRST O between P and S. Make this small five-color ring clearly more varied in hue and visually balanced, like jewel-colored lights at a party. Clockwise from the top: 12 o'clock luminous orchid purple (#B45EFF), 2 o'clock warm amber orange (#FF9A32) instead of pale pink, 5 o'clock vivid watermelon pink (#FC387A), 7 o'clock rich electric indigo (#6541EA) instead of purple, 10 o'clock slightly deeper softer azure blue (#218FDE) instead of bright cyan. Keep the wedges equally visually prominent, glossy with a thin light reflection on top and deep shade at bottom. Five distinct colors of similar visual weight. Preserve the dark gaps, the transparent hole in the center and the five existing wedge shapes. Keep ALL the other letters including the second O entirely violet, completely unchanged. Same transparent margins around all the letters as in source. No green. No added shapes, no effects outside the logo. Truly transparent PNG alpha around and between the letters, no colored backdrop.

**Ikona** (`impostor_icon.png`)

Exact color edit of this square game app icon. Keep the single five-piece ring, original proportions, centered placement, materials, bevels and silhouette. Keep the first O symbol a chunky ring of precisely FIVE glossy beveled pieces around its circular center hole. Exact new colors by position: top segment bright neon lavender violet #B56AFF, upper-right segment bubblegum pink #FF69BB in place of orange, lower-right segment deep hot pink #F22A8C, lower-left segment saturated royal purple #873CFF, left segment slightly darker electric cyan-blue #19B9EE. Keep the rounded dark plum outlines, small gaps, highlights and dimensional shading on every piece. No greens, yellows or oranges anywhere. Preserve the dark rounded square app tile underneath the ring, change only its color from navy to almost black aubergine purple #110622, including the space in the middle of the ring. Keep the four outer corners transparent. Square ratio 1:1, PNG. No wordmark, no lettering or additional elements.

</details>

## Testy

Polecenia dla Node.js 24 i PowerShella. Zacznij w głównym katalogu repozytorium.
Zależności są potrzebne wyłącznie do testów.

```powershell
Set-Location game/impostor/v4/tests
npm.cmd ci
$env:PLAYWRIGHT_BROWSERS_PATH = '0'
node node_modules/playwright/cli.js install --only-shell chromium firefox webkit
npm.cmd run test:all
```

Każdy zestaw można też wykonać osobno z katalogu `tests`.

| Polecenie | Zakres |
| --- | --- |
| `npm.cmd test` | Reguły, migracje, kopie, interfejs i 2400 kroków losowych z przerwami i wznowieniami w jsdom |
| `npm.cmd run test:words` | Brakujące dane, duplikaty, zdradzanie odpowiedzi, możliwość wylosowania alternatywy i ostrzeżenia o podpowiedziach |
| `npm.cmd run test:stress` | 200 000 krótkich gier, 2000 sesji po 100 rund i 300 000 dodatkowych losowań ról |
| `npm.cmd run test:browser` | Nacisk 3D mierzony w pikselach, gesty, klawiatura, stoper, punktacja, odzyskiwanie zapisu i wiele kart |
| `npm.cmd run test:visual` | Porównanie układu z V3 na ekranach 360 × 640, 390 × 844 i 1280 × 800 |

Symulacje używają powtarzalnych sekwencji losowych i małych pul testowych, żeby
wielokrotnie wyczerpać historię. Sprawdzają punktację po każdej rundzie. Wykrywają
odchylenia rozkładów większe niż 6 odchyleń standardowych. Audyt haseł sprawdza
oryginalne pliki. Błędy zatrzymują zestaw, uwagi redakcyjne wymagają oceny człowieka.
Sam audyt i długie symulacje działają również bez instalacji zależności.

Testy przeglądarkowe uruchamiają Chromium, Firefox i WebKit w osobnych profilach.
Ładują grę z dysku, blokują połączenia zewnętrzne i korzystają z czcionki systemowej.
Aby ograniczyć uruchomienie do jednego silnika, ustaw np. `$env:ENGINE = 'webkit'`.
Polecenie `Remove-Item Env:ENGINE` przywraca pełny zestaw. Zmienna `CHROME_PATH`
pozwala wskazać lokalny Chrome dla testów Chromium.

Porównanie wyglądu otwiera tę samą scenę w dwóch wersjach gry w tym samym silniku.
Obejmuje menu gry słownej oraz ustawienia, kolejność, wpisanie nicku i zakryty sekret
w obu trybach. Domyślnie test sprawdza układ względem sąsiedniego katalogu `v3`.
Kontroluje wczytywanie zdjęć, wymiary ekranu, położenie, wielkość i zaokrąglenie
widocznych elementów oraz napisy. Uwzględnia zmianę kolorów i zdjęcia tła w V4.

Aby dodatkowo porównać piksele, ustaw `REFERENCE_DIR` na katalog referencyjny z tym
samym motywem. Różnica ponad 0,05% pikseli po odfiltrowaniu wygładzania powoduje błąd.
Test zapisuje zrzuty obu wersji w `.visual-diffs`. Przy porównaniu pikseli i zgodnych
wymiarach zapisuje też mapę różnic.

Osobne testy mierzą nacisk przycisków. Neonoworóżowy przycisk odsłaniania przesuwa
się o 8 px, a cyjanowy przycisk przekazywania o 4 px. W obu przypadkach zostają
2 px dolnej krawędzi. W Chromium symulujemy też dłuższe przytrzymanie palcem i jego
zwolnienie nad nowym przyciskiem, żeby wykluczyć przypadkowe pominięcie gracza.

Na fizycznym telefonie warto dodatkowo sprawdzić klawiaturę systemową, zablokowanie
ekranu w czasie odsłaniania oraz zmianę aplikacji podczas pomiaru.
