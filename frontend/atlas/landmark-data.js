// Building centres from OpenStreetMap (ODbL); editorial sources accompany individual entries.
const cityLandmarks = [
  {
    "kind": "civic",
    "name": "Администрация городского округа Коломна",
    "lat": 55.095889,
    "lon": 38.766239,
    "address": "Советская площадь, 1",
    "note": "Здесь размещается администрация городского округа.",
    "source": "https://kolomnagrad.ru/contacts.html"
  },
  {
    "kind": "school",
    "name": "Радужненская детская школа искусств",
    "address": "39",
    "lat": 55.135492,
    "lon": 38.729326,
    "note": "",
    "source": "https://www.openstreetmap.org/way/109429192"
  },
  {
    "kind": "church",
    "name": "Церковь Иконы Божией Матери Казанская",
    "address": "",
    "lat": 55.131489,
    "lon": 38.727956,
    "note": "",
    "source": "https://www.openstreetmap.org/way/109429255"
  },
  {
    "kind": "church",
    "name": "Церковь Троицы Живоначальной",
    "address": "Октябрьская улица, 3",
    "lat": 55.06756,
    "lon": 38.841391,
    "note": "",
    "source": "https://www.openstreetmap.org/way/133476116"
  },
  {
    "kind": "school",
    "name": "Детская музыкальная школа №2",
    "address": "улица Цементников, 4А",
    "lat": 55.056201,
    "lon": 38.839462,
    "note": "",
    "source": "https://www.openstreetmap.org/way/136861892"
  },
  {
    "kind": "school",
    "name": "Детско-юношеская спортивная школа",
    "address": "проспект Кирова, 4",
    "lat": 55.090979,
    "lon": 38.765539,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169474524"
  },
  {
    "kind": "fortress",
    "name": "Грановитая башня",
    "address": "",
    "lat": 55.103125,
    "lon": 38.752187,
    "note": "Одна из сохранившихся башен Коломенского кремля.",
    "source": "https://kolomna-kreml.ru/"
  },
  {
    "kind": "fortress",
    "name": "Коломенская (Маринкина) башня",
    "address": "",
    "lat": 55.104463,
    "lon": 38.751013,
    "note": "Одна из сохранившихся башен Коломенского кремля.",
    "source": "https://kolomna-kreml.ru/"
  },
  {
    "kind": "school",
    "name": "Средняя общеобразовательная школа № 10",
    "address": "улица Дзержинского, 90",
    "lat": 55.082621,
    "lon": 38.770373,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169538419"
  },
  {
    "kind": "school",
    "name": "Средняя общеобразовательная школа № 10",
    "address": "улица Дзержинского, 83",
    "lat": 55.081244,
    "lon": 38.769847,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169538466"
  },
  {
    "kind": "church",
    "name": "Собор Воздвижения Честного Креста Господня",
    "address": "улица Лажечникова, 10",
    "lat": 55.103669,
    "lon": 38.753989,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169549403"
  },
  {
    "kind": "fortress",
    "name": "Семёновская башня",
    "address": "",
    "lat": 55.103906,
    "lon": 38.759828,
    "note": "Одна из сохранившихся башен Коломенского кремля.",
    "source": "https://kolomna-kreml.ru/"
  },
  {
    "kind": "fortress",
    "name": "Спасская башня",
    "address": "",
    "lat": 55.104569,
    "lon": 38.761132,
    "note": "Одна из сохранившихся башен Коломенского кремля.",
    "source": "https://kolomna-kreml.ru/"
  },
  {
    "kind": "fortress",
    "name": "Ямская (Троицкая) башня",
    "address": "",
    "lat": 55.102991,
    "lon": 38.756761,
    "note": "Одна из сохранившихся башен Коломенского кремля.",
    "source": "https://kolomna-kreml.ru/"
  },
  {
    "kind": "fortress",
    "name": "Погорелая (Алексеевская) башня",
    "address": "",
    "lat": 55.105109,
    "lon": 38.762491,
    "note": "Одна из сохранившихся башен Коломенского кремля.",
    "source": "https://kolomna-kreml.ru/"
  },
  {
    "kind": "church",
    "name": "Церковь Успения Пресвятой Богородицы",
    "address": "Брусенский переулок, 36",
    "lat": 55.103743,
    "lon": 38.753217,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169605552"
  },
  {
    "kind": "church",
    "name": "Церковь Никиты Великомученика",
    "address": "Посадская улица, 32",
    "lat": 55.105862,
    "lon": 38.773917,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169636259"
  },
  {
    "kind": "church",
    "name": "Церковь Рождества Христова",
    "address": "",
    "lat": 55.104472,
    "lon": 38.772584,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169636263"
  },
  {
    "kind": "church",
    "name": "Церковь Николы на Посаде",
    "address": "Посадская улица, 18",
    "lat": 55.105072,
    "lon": 38.770552,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169636278"
  },
  {
    "kind": "museum",
    "name": "Музей Коломенская пастила",
    "address": "Посадская улица, 13А",
    "lat": 55.104667,
    "lon": 38.769932,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169636353"
  },
  {
    "kind": "church",
    "name": "Церковь Богоявления Господня",
    "address": "Гончарная улица, 8",
    "lat": 55.104068,
    "lon": 38.778305,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169641670"
  },
  {
    "kind": "museum",
    "name": "Музей Органической Культуры",
    "address": "улица Казакова, 10",
    "lat": 55.104252,
    "lon": 38.75613,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169684490"
  },
  {
    "kind": "museum",
    "name": "Музей «DIMA» / Музей Традиции",
    "address": "улица Казакова, 6",
    "lat": 55.104277,
    "lon": 38.755647,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169684502"
  },
  {
    "kind": "school",
    "name": "Детская спортивная школа",
    "address": "улица Дзержинского, 18",
    "lat": 55.077845,
    "lon": 38.793778,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169707060"
  },
  {
    "kind": "church",
    "name": "Часовня Владимира равноапостольного и Анастасии Узорешительницы",
    "address": "",
    "lat": 55.104697,
    "lon": 38.757101,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169734002"
  },
  {
    "kind": "church",
    "name": "Собор Успения Пресвятой Богородицы",
    "address": "",
    "lat": 55.105567,
    "lon": 38.758414,
    "note": "",
    "source": "https://www.openstreetmap.org/way/169739379"
  },
  {
    "kind": "church",
    "name": "Церковь Бориса и Глеба",
    "address": "",
    "lat": 55.108586,
    "lon": 38.748949,
    "note": "",
    "source": "https://www.openstreetmap.org/way/170069169"
  },
  {
    "kind": "church",
    "name": "Церковь Иконы Божией Матери Знамение",
    "address": "",
    "lat": 55.199627,
    "lon": 38.608227,
    "note": "",
    "source": "https://www.openstreetmap.org/way/170253172"
  },
  {
    "kind": "church",
    "name": "Церковь Троицы Живоначальной",
    "address": "улица Ленина, 18",
    "lat": 54.853115,
    "lon": 38.561974,
    "note": "",
    "source": "https://www.openstreetmap.org/way/174817731"
  },
  {
    "kind": "school",
    "name": "школа №2",
    "address": "улица Ленина, 63",
    "lat": 54.853185,
    "lon": 38.553058,
    "note": "",
    "source": "https://www.openstreetmap.org/way/174909422"
  },
  {
    "kind": "church",
    "name": "Церковь Иоанна Богослова",
    "address": "1",
    "lat": 55.101924,
    "lon": 38.755559,
    "note": "",
    "source": "https://www.openstreetmap.org/way/176047839"
  },
  {
    "kind": "church",
    "name": "Церковь Михаила Архангела",
    "address": "Гражданская улица, 71",
    "lat": 55.103105,
    "lon": 38.749532,
    "note": "",
    "source": "https://www.openstreetmap.org/way/176047841"
  },
  {
    "kind": "church",
    "name": "Церковь Вознесения Господня",
    "address": "Красногвардейская улица, 8А",
    "lat": 55.100618,
    "lon": 38.762188,
    "note": "",
    "source": "https://www.openstreetmap.org/way/176636406"
  },
  {
    "kind": "church",
    "name": "Церковь Петра и Павла",
    "address": "",
    "lat": 55.095742,
    "lon": 38.769232,
    "note": "",
    "source": "https://www.openstreetmap.org/way/176684293"
  },
  {
    "kind": "church",
    "name": "Церковь Иконы Божией Матери Феодоровская",
    "address": "",
    "lat": 55.118914,
    "lon": 38.760287,
    "note": "",
    "source": "https://www.openstreetmap.org/way/176758626"
  },
  {
    "kind": "factory",
    "name": "Музейная фабрика пастилы",
    "address": "Полянская улица, 4",
    "lat": 55.102244,
    "lon": 38.770309,
    "note": "На месте фабрики купцов Чуприковых сегодня показывают, как готовили коломенскую пастилу.",
    "source": "https://kolomna-pastila.com/"
  },
  {
    "kind": "church",
    "name": "Церковь Покрова Пресвятой Богородицы",
    "address": "Москворецкий переулок, 8",
    "lat": 55.105757,
    "lon": 38.767243,
    "note": "",
    "source": "https://www.openstreetmap.org/way/176947020"
  },
  {
    "kind": "church",
    "name": "Дом Молитвы",
    "address": "Боинская улица, 2",
    "lat": 55.090457,
    "lon": 38.782633,
    "note": "",
    "source": "https://www.openstreetmap.org/way/177176903"
  },
  {
    "kind": "church",
    "name": "Церковь Николы Гостиного",
    "address": "улица Лазарева, 16",
    "lat": 55.105794,
    "lon": 38.75999,
    "note": "",
    "source": "https://www.openstreetmap.org/way/177325702"
  },
  {
    "kind": "church",
    "name": "Церковь Воздвижения Честного Креста Господня",
    "address": "улица Исаева, 3",
    "lat": 55.105791,
    "lon": 38.762016,
    "note": "",
    "source": "https://www.openstreetmap.org/way/177326008"
  },
  {
    "kind": "school",
    "name": "Школа № 3",
    "address": "улица Лазарева, 12",
    "lat": 55.105812,
    "lon": 38.756805,
    "note": "",
    "source": "https://www.openstreetmap.org/way/177513293"
  },
  {
    "kind": "church",
    "name": "Храм Тихвинской иконы Божией Матери",
    "address": "",
    "lat": 55.10585,
    "lon": 38.757889,
    "note": "",
    "source": "https://www.openstreetmap.org/way/177513294"
  },
  {
    "kind": "factory",
    "name": "Шёлковая фабрика",
    "address": "Уманская улица, 3Д",
    "lat": 55.101248,
    "lon": 38.767873,
    "note": "Музей-лаборатория в корпусе шёлкоткацкого производства купцов Левиных и Бабаевых.",
    "source": "https://silkfactory.ru/"
  },
  {
    "kind": "church",
    "name": "Церковь Троицы Живоначальной",
    "address": "улица Толстикова, 56",
    "lat": 55.097738,
    "lon": 38.75027,
    "note": "",
    "source": "https://www.openstreetmap.org/way/181067771"
  },
  {
    "kind": "church",
    "name": "Церковь Николая Чудотворца",
    "address": "",
    "lat": 55.104672,
    "lon": 38.815496,
    "note": "",
    "source": "https://www.openstreetmap.org/way/214757522"
  },
  {
    "kind": "school",
    "name": "Автошкола ДОСААФ",
    "address": "улица Астахова, 2",
    "lat": 55.069301,
    "lon": 38.75519,
    "note": "",
    "source": "https://www.openstreetmap.org/way/221175557"
  },
  {
    "kind": "church",
    "name": "Церковь Троицы Живоначальной",
    "address": "",
    "lat": 55.060762,
    "lon": 38.759891,
    "note": "",
    "source": "https://www.openstreetmap.org/way/221180398"
  },
  {
    "kind": "church",
    "name": "Церковь Успения Пресвятой Богородицы",
    "address": "Школьная улица, 34А",
    "lat": 54.9158,
    "lon": 38.688733,
    "note": "",
    "source": "https://www.openstreetmap.org/way/221517275"
  },
  {
    "kind": "church",
    "name": "Собор Богоявления Господня",
    "address": "",
    "lat": 55.079251,
    "lon": 38.833412,
    "note": "",
    "source": "https://www.openstreetmap.org/way/225270151"
  },
  {
    "kind": "church",
    "name": "Церковь Сергия Радонежского",
    "address": "",
    "lat": 55.079192,
    "lon": 38.832745,
    "note": "",
    "source": "https://www.openstreetmap.org/way/225270152"
  },
  {
    "kind": "church",
    "name": "Церковь Введения Пресвятой Богородицы",
    "address": "",
    "lat": 55.07973,
    "lon": 38.832699,
    "note": "",
    "source": "https://www.openstreetmap.org/way/225270183"
  },
  {
    "kind": "church",
    "name": "Церковь Илии Пророка",
    "address": "",
    "lat": 55.119996,
    "lon": 38.733972,
    "note": "",
    "source": "https://www.openstreetmap.org/way/228660444"
  },
  {
    "kind": "church",
    "name": "Церковь Сергия Радонежского",
    "address": "",
    "lat": 55.034281,
    "lon": 38.613559,
    "note": "",
    "source": "https://www.openstreetmap.org/way/229884664"
  },
  {
    "kind": "church",
    "name": "Церковь Илии Пророка",
    "address": "",
    "lat": 55.21336,
    "lon": 38.487888,
    "note": "",
    "source": "https://www.openstreetmap.org/way/235963560"
  },
  {
    "kind": "church",
    "name": "Церковь Сергия Радонежского",
    "address": "улица Кирова, 147А",
    "lat": 55.061078,
    "lon": 38.760231,
    "note": "",
    "source": "https://www.openstreetmap.org/way/238417070"
  },
  {
    "kind": "church",
    "name": "Церковь Зачатия Иоанна Предтечи",
    "address": "Городищенская улица, 102А",
    "lat": 55.100039,
    "lon": 38.725533,
    "note": "",
    "source": "https://www.openstreetmap.org/way/263377208"
  },
  {
    "kind": "church",
    "name": "Церковь Вознесения Господня",
    "address": "",
    "lat": 54.867503,
    "lon": 38.756214,
    "note": "",
    "source": "https://www.openstreetmap.org/way/306177320"
  },
  {
    "kind": "church",
    "name": "Церковь Рождества Пресвятой Богородицы",
    "address": "Центральная улица, 64",
    "lat": 54.823833,
    "lon": 38.56839,
    "note": "",
    "source": "https://www.openstreetmap.org/way/306180701"
  },
  {
    "kind": "church",
    "name": "Собор Рождества Пресвятой Богородицы",
    "address": "",
    "lat": 55.119214,
    "lon": 38.760356,
    "note": "",
    "source": "https://www.openstreetmap.org/way/309161634"
  },
  {
    "kind": "church",
    "name": "Церковь Сергия Радонежского",
    "address": "",
    "lat": 54.896023,
    "lon": 38.611197,
    "note": "",
    "source": "https://www.openstreetmap.org/way/360104629"
  },
  {
    "kind": "church",
    "name": "Церковь Введения Пресвятой Богородицы",
    "address": "",
    "lat": 55.129636,
    "lon": 38.819844,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166544"
  },
  {
    "kind": "church",
    "name": "Церковь Казанской иконы Божией Матери",
    "address": "",
    "lat": 55.009051,
    "lon": 38.540876,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166549"
  },
  {
    "kind": "church",
    "name": "Церковь Иоанна Предтечи",
    "address": "",
    "lat": 55.159024,
    "lon": 38.617893,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166552"
  },
  {
    "kind": "church",
    "name": "Церковь Кирилла и Мефодия",
    "address": "",
    "lat": 55.188387,
    "lon": 38.777855,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166553"
  },
  {
    "kind": "church",
    "name": "Церковь Никиты Великомученика",
    "address": "Центральная улица, 94",
    "lat": 55.171678,
    "lon": 38.726065,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166554"
  },
  {
    "kind": "church",
    "name": "Церковь Николая Чудотворца",
    "address": "",
    "lat": 55.131969,
    "lon": 39.222528,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166555"
  },
  {
    "kind": "church",
    "name": "Церковь Николая Чудотворца",
    "address": "",
    "lat": 55.204409,
    "lon": 38.900916,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166558"
  },
  {
    "kind": "church",
    "name": "Церковь Покрова Пресвятой Богородицы",
    "address": "",
    "lat": 55.010085,
    "lon": 38.637788,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166569"
  },
  {
    "kind": "church",
    "name": "Церковь Покрова Пресвятой Богородицы",
    "address": "",
    "lat": 55.168625,
    "lon": 38.689801,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166571"
  },
  {
    "kind": "church",
    "name": "Церковь Покрова Пресвятой Богородицы",
    "address": "",
    "lat": 55.237742,
    "lon": 38.721907,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166572"
  },
  {
    "kind": "church",
    "name": "Церковь Преображения Господня",
    "address": "",
    "lat": 54.954821,
    "lon": 38.511868,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166574"
  },
  {
    "kind": "church",
    "name": "Церковь Рождества Пресвятой Богородицы",
    "address": "",
    "lat": 55.030713,
    "lon": 38.51546,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166576"
  },
  {
    "kind": "church",
    "name": "Церковь Рождества Христова",
    "address": "",
    "lat": 55.055242,
    "lon": 38.577463,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166579"
  },
  {
    "kind": "church",
    "name": "Церковь Успения Пресвятой Богородицы",
    "address": "",
    "lat": 55.205533,
    "lon": 38.743468,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367166589"
  },
  {
    "kind": "church",
    "name": "Церковь Николая Чудотворца",
    "address": "",
    "lat": 55.199842,
    "lon": 38.743818,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367874179"
  },
  {
    "kind": "church",
    "name": "Церковь Успения Пресвятой Богородицы",
    "address": "",
    "lat": 55.12119,
    "lon": 38.625447,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367874183"
  },
  {
    "kind": "church",
    "name": "Церковь Успения Пресвятой Богородицы",
    "address": "",
    "lat": 55.214885,
    "lon": 38.671666,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367874184"
  },
  {
    "kind": "church",
    "name": "Церковь Владимирской иконы Божией Матери",
    "address": "",
    "lat": 55.20016,
    "lon": 38.529778,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367889481"
  },
  {
    "kind": "church",
    "name": "Часовня Николая Чудотворца",
    "address": "",
    "lat": 55.141448,
    "lon": 38.797484,
    "note": "",
    "source": "https://www.openstreetmap.org/way/367889482"
  },
  {
    "kind": "church",
    "name": "Церковь Николая Чудотворца",
    "address": "",
    "lat": 55.208939,
    "lon": 38.794119,
    "note": "",
    "source": "https://www.openstreetmap.org/way/370050713"
  },
  {
    "kind": "church",
    "name": "Церковь Николая Чудотворца",
    "address": "",
    "lat": 54.862688,
    "lon": 38.470772,
    "note": "",
    "source": "https://www.openstreetmap.org/way/383325811"
  },
  {
    "kind": "church",
    "name": "Церковь Сошествия Святого Духа",
    "address": "",
    "lat": 55.193215,
    "lon": 38.4869,
    "note": "",
    "source": "https://www.openstreetmap.org/way/513496614"
  },
  {
    "kind": "church",
    "name": "Церковь Димитрия Солунского",
    "address": "",
    "lat": 54.923015,
    "lon": 38.516174,
    "note": "",
    "source": "https://www.openstreetmap.org/way/634971128"
  },
  {
    "kind": "church",
    "name": "Церковь Валаамской иконы Божией Матери",
    "address": "",
    "lat": 55.220713,
    "lon": 38.694141,
    "note": "",
    "source": "https://www.openstreetmap.org/way/697019474"
  },
  {
    "kind": "church",
    "name": "Водосвятная часовня",
    "address": "",
    "lat": 55.078844,
    "lon": 38.832558,
    "note": "",
    "source": "https://www.openstreetmap.org/way/735807820"
  },
  {
    "kind": "church",
    "name": "Церковь Рождества Христова",
    "address": "",
    "lat": 54.995083,
    "lon": 38.722806,
    "note": "",
    "source": "https://www.openstreetmap.org/way/748841894"
  },
  {
    "kind": "church",
    "name": "Церковь Иконы Божией Матери Казанская",
    "address": "",
    "lat": 55.140233,
    "lon": 38.454624,
    "note": "",
    "source": "https://www.openstreetmap.org/way/748841900"
  },
  {
    "kind": "church",
    "name": "Церковь-часовня Иконы Божией Матери Смоленская",
    "address": "Зелёная улица, 41",
    "lat": 55.131555,
    "lon": 38.690814,
    "note": "",
    "source": "https://www.openstreetmap.org/way/748841905"
  }
];
