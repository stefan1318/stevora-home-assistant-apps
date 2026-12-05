# Покритие по HA entity домейни

Списъкът е сверен с [генерирания списък на HA Core 2026.12.0](https://github.com/home-assistant/core/blob/2026.12.0/homeassistant/generated/entity_platforms.py) и с [HA More Info контролите](https://github.com/home-assistant/frontend/tree/dev/src/dialogs/more-info/controls). Включени са и основни Core helpers извън списъка на платформите. Това е проверка на изходния код и публичните Core договори. Реални марки, custom integrations и специфични команди се валидират отделно.

Всяко четимо entity може да даде основно състояние през Adaptive Discovery. Имена, стаи, групиране и видимост за регистрирани entities се управляват през Device Manager. Специализирани полета са описани в колоната „Информация“. Действия се извеждат само при наличност, право за контрол, налична HA услуга и приложим feature флаг. Непознати домейни остават само за четене.

| HA домейн | Информация и контрол в Native UI | Остава за пълно покритие |
| --- | --- | --- |
| `ai_task` | Състояние | Параметри и изпълнение на AI задачи |
| `air_quality` | Разпознати показания за частици и индекс | Специфични вещества, единици и история |
| `alarm_control_panel` | Състояние, позволените arm режими и disarm без код, с потвърждение | Формуляр за PIN и проверки с реална аларма |
| `assist_satellite` | Състояние, отделен Native Assist | Сателитни операции и настройки по апарат |
| `binary_sensor` | Състояние, тип на показанието и наличност | История по тип и специални визуализации |
| `button` | Press при налична услуга, с потвърждение | Интеграционни сценарии |
| `calendar` | Текущо събитие и начален/краен час | Календарен изглед и редактиране |
| `camera` | Състояние и класификация | Stream, snapshot и camera-specific контроли |
| `climate` | Температура, режими и поддържани климатични действия | Диапазон, влажност и комбинирани контроли по модел |
| `conversation` | Native Assist разговор | Конфигурация на всички provider-specific опции |
| `cover` | Open/close/stop, позиция и позиция на наклона | Отделни tilt open/close/stop и специални режими |
| `date` | Състояние | Date picker и запис |
| `datetime` | Състояние | Date/time picker и запис |
| `device_tracker` | Състояние и scoped изглед за присъствие | Специфични атрибути, история и зони |
| `event` | Състояние | Тип и история на събитията |
| `fan` | Захранване, скорост, профил, посока и осцилация | Тестове на флаговете за различни модели |
| `geo_location` | Състояние | Различните geo събития и визуализации |
| `humidifier` | Захранване, влажност, безопасни граници и режим | Проверка с реален humidifier/dehumidifier |
| `image` | Състояние | Изобразяване на защитено HA изображение |
| `image_processing` | Състояние | Резултати, събития и сканиране |
| `infrared` | Състояние | Типизирано управление на команди и обучение |
| `lawn_mower` | Старт, пауза, стоп, връщане и батерия според HA | Зони, карти и hardware проверка |
| `light` | Захранване, dimming, цвят, температура и ефекти според HA | Други color modes, transitions и model-specific опции |
| `lock` | Състояние и lock/unlock/open без код, с потвърждение | PIN и hardware проверка |
| `media_player` | Самостоятелни флагове за захранване, volume, mute, source, sound mode и основни playback действия | Browse/play media, seek, групи, произволни източници |
| `notify` | Състояние | Типизирани адресати и редактор за известия |
| `number` | Стойност, единица и typed set за primary entity | Техническите и енергийните параметри остават ограничени |
| `radio_frequency` | Състояние | Типизирани устройства и команди |
| `remote` | Захранване чрез Core turn_on/turn_off | Activities, send_command, learn/delete и фирмени бутони |
| `scene` | Активиране с потвърждение | Създаване, редактиране и преглед на целевото състояние |
| `select` | Текуща стойност и избор от HA options за primary entity | Техническите и енергийните параметри остават ограничени |
| `sensor` | Стойност, единица и подходяща категория | История и специализирани класове показания |
| `siren` | On/off по флагове, с потвърждение | Tone, duration и volume |
| `stt` | Свързване през Assist pipeline | Отделен provider lifecycle |
| `switch` | Включване/изключване | Vendor-specific диагностични контроли |
| `text` | Състояние според HA visibility | Типизиран запис и защитени полета |
| `time` | Състояние | Time picker и запис |
| `timer_list` | Състояние | Създаване и управление на списъци с таймери |
| `todo` | Състояние | Списък и редактиране на задачи |
| `tts` | Свързване през Assist pipeline | Отделен provider lifecycle |
| `update` | Текуща и последна версия, прогрес при наличност и отделен STEVORA Update Center | Инсталация на update entities, release notes, backup policy |
| `vacuum` | Състояние, батерия, start/pause/stop, dock, locate, spot и засмукване | Карти, сегменти, clean-area и действия на производителя |
| `valve` | Open/close/stop и позиция по флагове, с потвърждение | Hardware проверка и параметри на интеграцията |
| `wake_word` | Свързване през Assist pipeline | Отделен provider lifecycle |
| `water_heater` | Температура, режим, away и захранване по флагове и граници | Hardware проверка и специфични режими |
| `weather` | Основни атмосферни показания | Прогноза и графики |
| `automation`, `script` | Основни действия и native редактор за поддържани automation операции | Script fields, traces, blueprints и пълен редактор |
| `counter`, `timer` | Increment/decrement/reset и start/pause/cancel/finish | Промяна на настройки и продължителност |
| `input_boolean`, `input_button`, `input_number`, `input_select` | Режим, натискане, числова стойност в граници, избор | Helper lifecycle |
| `input_datetime`, `input_text` | Основно състояние | Типизиран редактор и помощни форми |
| `person`, `sun`, `zone`, `group` | Състояние и поддържани показания в наличните Native изгледи | Управление на зони, групи, история и life cycle |

При произволен integration-specific service са необходими договор за полетата,
правила за целевия entity и тестове с тази интеграция. Списъкът с Core услуги
сам по себе си няма достатъчно информация за безопасно автоматично публикуване
на всеки vendor control. [Системна и административна матрица](NATIVE-ADMIN-GAPS-BG.md).
