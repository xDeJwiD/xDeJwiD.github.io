# Time Impostor V4

Wejdź w [Time Impostor](time.html) z menu gry słownej. Przy pierwszym wejściu
otwierają się ustawienia. Jeżeli jest zapis, menu udostępnia również wznowienie.
Oba tryby mają niezależną historię, punkty i bieżące rozdanie.

## Zasady

Ustaw zakres od 0 do 60 sekund i dokładność od 0 do 2 miejsc po przecinku.
Domyślnie losowany jest czas od 3 do 15 sekund z jednym miejscem po przecinku.
Zakres musi zawierać przynajmniej jedną wartość o wskazanej dokładności.
Przykładowo przedział 1,01–1,09 s wymaga dwóch miejsc po przecinku.

Zwykli gracze dostają ten sam czas. Impostorzy widzą rolę i wybraną wskazówkę.

| Ustawienie | Przykład dla 12,3 s w zakresie 3–15 s |
| --- | --- |
| Brak | Tylko informacja o roli |
| Przedział | 10,00–15,00 s |
| XX,XX | XX,X s |

Podpowiedzi używają pasm dziesięciosekundowych. Jeśli skrajne pasmo zawierałoby
tylko jeden możliwy czas, łączy się z sąsiednim. W przedziale 0–60 s również
dla 60 s wyświetli się 50,00–60,00 s. Gdy w całym zakresie mieści się tylko jedna
wartość, jest ona z góry znana. Maska pokazuje liczbę cyfr.

Gra losuje bez powtórzeń w dostępnym zakresie. Historia pamięta czas w setnych
częściach sekundy, więc 5 s i 5,00 s są tą samą wartością po zmianie ustawień.
Po wyczerpaniu puli resetują się wyłącznie czasy dostępne w obecnym zakresie
i z bieżącą dokładnością.

## Pomiar

Po ostatnim przekazaniu telefonu pojawia się wspólny stoper. Nie ma losowania
rozpoczynającego. Dotknięcie uruchamia pomiar, kolejne go zatrzymuje, a trzecie
przywraca START. Działają też Spacja i Enter. Przewijanie do statystyk anulujące
dotknięcie przywraca poprzedni stan stopera.

„Pokazuj czas na żywo” jest domyślnie wyłączone. Czas wynika z różnicy wskazań
`performance.now()`. Wynik jest zaokrąglany raz, według dokładności bieżącej rundy.
Można przekroczyć wylosowany czas. Zmiany ustawień obowiązują od następnej rundy.

Ukrycie karty, utrata fokusu lub opuszczenie ekranu przerywają trwający pomiar.
Pojedyncze próby są tymczasowe. Gracze sami określają wynik rundy po wybraniu
„Zakończ rundę”. Zapis i punktację opisuje [instrukcja V4](README.md).
