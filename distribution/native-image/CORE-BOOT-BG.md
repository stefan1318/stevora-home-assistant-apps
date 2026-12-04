# HTTP портове при чисто стартиране на STEVORA OS

| Услуга | Порт | Конфигурация |
| --- | --- | --- |
| STEVORA gateway | TCP 80 | `stevora-native-web.service` |
| Home Assistant Core | TCP 8123 | `/mnt/data/supervisor/homeassistant/.storage/http` |

Supervisor стартира Core с host networking и монтира директорията
`supervisor/homeassistant` като `/config`. Двата процеса споделят портовете
на машината. При чиста инсталация на Core под Supervisor фабричният порт е
80 от HA Core 2026.8. В PR #56 Core мигрира блока `http:` от YAML към
`pending`. Ако никой не промотира пробната настройка, Core отбелязва
`not_promoted` след пет минути и се рестартира с `stable`. Конфликтът
на порт 80 зависи от състоянието на listeners при рестарта.

Изолираният UTM тест на PR #56 показа и предшестващ конфликт: временната
HA landing page се опитва да слуша на TCP 80, а Supervisor 2026.12.0
резервира Core порт 80 по подразбиране. Пълният Core 2026.12.0 вече се
зарежда в data image по време на build. Supervisor чете версията и
резервирания порт 8123 от `/mnt/data/supervisor/homeassistant.json` още
преди стартиране на Core. Готовият образ е по-голям заради Core layers.

Новият образ записва версия 1 на HTTP store при сглобяване на чистия
data image. Core мигрира този формат в `stable` с празен `pending`.
Този формат се поддържа от HA Core 2026.8–2026.12. Gateway се свързва с Core
през loopback. Порт 8123 остава достъпен според HA networking и firewall.

При недостъпен Core `/recovery` показва диагностика, ако gateway работи.
UTM конзолата остава достъпна при липса на HTTP. Използвай `ha core info`,
`ha core logs`, `ha supervisor logs` и от host shell
`journalctl -u stevora-native-web -b`. Появата на native UI сама по себе
си не потвърждава успешно стартиране на Core.

Поправката е за чисти образи. Съществуващ или възстановен store и YAML
изискват отделна миграция. За VM с данни запази snapshot и backup преди
възстановяване или промени по настройките. За празна тестова VM може да
се импортира чистият поправен диск в нова VM.
