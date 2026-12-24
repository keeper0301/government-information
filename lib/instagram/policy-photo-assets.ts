// ============================================================
// Card/reel photo provenance — metadata only, never rendered on cards
// ============================================================
// Sources are CC0, public domain, or KOGL Type 1 Korean photographs.
// Card overlays and captions must not print these credits.
// jeju-doryeong-ro was rejected: Commons permission text is CC BY 3.0.
// ============================================================

export type PolicyPhotoLicense = "CC0" | "Public Domain" | "KOGL Type 1";

export type PolicyPhotoAsset = {
  file: string;
  sourceUrl: string;
  license: PolicyPhotoLicense;
  licenseUrl: string;
  place: string;
  notes: string;
};

export const POLICY_PHOTO_ASSETS: PolicyPhotoAsset[] = [
  {
    file: "jeju-bus.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Island_Bus_Stop_and_Double-door_Bus_in_Jeju_City_Korea.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "제주시 섬식 정류장·양문형 버스",
    notes: "제주특별자치도청 대중교통과. 정류장 가맹 전화번호와 착석자 얼굴은 모자이크+블러 처리.",
  },
  {
    file: "korea-charter-buses.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:2023-08-05_buses_at_25th_WSJ_Saemangeum_-_WSJ_2023.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "전북 부안 새만금 전세·관광버스",
    notes: "원거리 인물 얼굴은 모자이크+블러 처리.",
  },
  {
    file: "korea-highway.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Korean_highway_Expressway_in_South_Korea_Sign.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "한국 고속도로 버스전용차로 안내",
    notes: "인물·전화번호 없음.",
  },
  {
    file: "hallasan-crater.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Hallasan_2.jpg",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "한라산 백록담",
    notes: "원경 인물은 식별 불가.",
  },
  {
    file: "jeju-yeondong.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Yeon-dong_Jeju_City_Korea.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "제주시 연동 제주도청 주변 도로·회전교차로",
    notes: "제주특별자치도청 대중교통과. 항공 원경이라 얼굴·전화번호 식별 불가.",
  },
  {
    file: "jeju-yongmeori.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Yongmeori_Coast.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "서귀포 용머리해안·해안도로",
    notes: "원경 보행자는 식별 불가.",
  },
  {
    file: "jeju-city-hall.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Jeju_City_Hall.JPG",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "제주시청",
    notes: "보행자 얼굴은 모자이크+블러 처리.",
  },
  {
    file: "jeju-sinjeju.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:KT_Sinjeju_and_MBC_Jeju_buildings.JPG",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "제주시 신제주 거리",
    notes: "인물 없음.",
  },
  {
    file: "jeju-stone-park.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Jeju_Stone_Park_07.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "제주돌문화공원",
    notes: "인물 없음.",
  },
  {
    file: "daejeon-market-fabric.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Daejeon_Jungang_Market,_Dong-gu_03.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "대전 중앙시장 원단 좌판",
    notes: "대한민국역사박물관 현대사아카이브. 좌측 인물 실루엣은 모자이크+블러 처리.",
  },
  {
    file: "daejeon-market-stall.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Daejeon_Jungang_Market,_Dong-gu_05.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "대전 중앙시장 점포 입구",
    notes: "상호 안내판만 있고 전화번호·얼굴 없음.",
  },
  {
    file: "daejeon-market-hall.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Daejeon_Jungang_Market,_Dong-gu_06.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "대전 중앙시장 아케이드 천장",
    notes: "인물·전화번호 없음.",
  },
  {
    file: "daejeon-market-seafood.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Daejeon_Jungang_Market,_Dong-gu_07.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "대전 중앙시장 수산 좌판",
    notes: "인물·전화번호 없음.",
  },
  {
    file: "daejeon-market-signs.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Daejeon_Jungang_Market,_Dong-gu_08.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "대전 중앙시장 생활역·양키시장 안내",
    notes: "인물·전화번호 없음.",
  },
  {
    file: "daejeon-market-aerial.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Daejeon_Jungang_Market,_Dong-gu_09.jpg",
    license: "KOGL Type 1",
    licenseUrl: "https://www.kogl.or.kr/info/licenseType1.do",
    place: "대전 중앙시장 일대 항공 원경",
    notes: "원경이라 얼굴·전화번호 식별 불가.",
  },
  {
    file: "gwangjang-jeon.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Korean_pancakes_and_pan-fried_foods_at_Gwangjang_Market.jpg",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "서울 광장시장 전 좌판",
    notes: "미 육군 촬영 퍼블릭 도메인. 인물 없음.",
  },
  {
    file: "gwangjang-market.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Gwangjang_Market,_Seoul_01.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "서울 광장시장 정문",
    notes: "보행자 얼굴은 모자이크+블러 처리.",
  },
  {
    file: "daejeon-expo-drum.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Dragon_Drum_in_Daejeon_01.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "대전 엑스포 기념 용고",
    notes: "인물·전화번호 없음.",
  },
  {
    file: "daejeon-expo-bridge.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Expo_Bridge_Daejeon_at_night.jpg",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "대전 엑스포다리 야경",
    notes: "인물 없음.",
  },
  {
    file: "seoul-coex.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Seoul-COEX.jpg",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "서울 코엑스 동문",
    notes: "원경·근경 인물 얼굴은 모자이크+블러 처리.",
  },
  {
    file: "busan-container.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:2018-10-20_Busan_Harbor_Bridge_with_Container_Terminal.jpg",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "부산항대교와 컨테이너 터미널",
    notes: "인물 없음.",
  },
  {
    file: "busan-ferry.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Busan_ferry_terminal_15.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "부산 연안 여객·화물 부두",
    notes: "인물 없음.",
  },
  {
    file: "busan-port.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Busan_Port_Bridge_and_Ships.png",
    license: "Public Domain",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/deed.ko",
    place: "부산항대교와 항만 크레인",
    notes: "인물 없음.",
  },
  {
    file: "korea-garden-path.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:2020-07-30_things_places_in_south_korea_IMG_6474.jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "한국 농원 진입로",
    notes: "인물·전화번호 없음.",
  },
  {
    file: "korea-coast-road.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ansan_City_Daebuhwanguem-ro_Road_20241102_(01).jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "안산 대부황금로 해안 도로",
    notes: "전방 차량은 원거리이며 번호판은 식별되지 않음.",
  },
  {
    file: "korea-coast-road-2.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ansan_City_Daebuhwanguem-ro_Road_20241102_(04).jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "안산 대부황금로 과속단속 구간",
    notes: "차량 번호판은 식별되지 않음.",
  },
  {
    file: "korea-coast-road-3.webp",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ansan_City_Daebuhwanguem-ro_Road_20241102_(05).jpg",
    license: "CC0",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/deed.ko",
    place: "안산 대부황금로 해안 방호벽 구간",
    notes: "차량 번호판은 식별되지 않음.",
  },
];
