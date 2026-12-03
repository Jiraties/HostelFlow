export type FormulaBlock =
  | {
      kind: "fraction";
      result: string;
      numerator: string;
      denominator: string;
      multiplier?: string;
    }
  | {
      kind: "sum";
      result: string;
      terms: Array<{ label: string; sign?: "+" | "−" | "±" }>;
    };

export type AnalyticsMetricGuideId =
  | "total_revenue"
  | "collected_revenue"
  | "outstanding_balance"
  | "occupancy"
  | "revpab"
  | "adr"
  | "performance_trend"
  | "revenue_breakdown"
  | "upcoming_occupancy"
  | "room_revenue"
  | "services_revenue"
  | "revenue_vs_collected"
  | "payment_mix"
  | "services_breakdown"
  | "inventory_performance"
  | "inventory_private"
  | "inventory_dorm"
  | "room_groups"
  | "day_of_week"
  | "room_blocks"
  | "active_bookings"
  | "avg_los"
  | "avg_lead_time"
  | "cancel_noshow"
  | "extension_rate"
  | "channel_performance"
  | "channel_comparison"
  | "los_distribution"
  | "guest_origins";

export type AnalyticsMetricGuide = {
  id: AnalyticsMetricGuideId;
  title: string;
  summary: string;
  formulas?: FormulaBlock[];
  included?: string[];
  excluded?: string[];
  notes?: string[];
};

export const ANALYTICS_METRIC_GUIDES: Record<
  AnalyticsMetricGuideId,
  AnalyticsMetricGuide
> = {
  total_revenue: {
    id: "total_revenue",
    title: "Total Revenue (รายได้รวม)",
    summary:
      "รายได้ทั้งหมดที่โฮสเทลทำได้ในช่วงวันที่เลือก ทั้งที่เก็บเงินแล้วและยังค้างชำระ",
    formulas: [
      {
        kind: "sum",
        result: "Total Revenue",
        terms: [
          { label: "ค่าห้องจากการจองเดิม" },
          { sign: "+", label: "ค่าห้อง Extension" },
          { sign: "+", label: "บริการเสริมและขายหน้าร้าน" },
          { sign: "+", label: "ค่าธรรมเนียม No-Show และยกเลิก" },
          { sign: "+", label: "ค่าธรรมเนียมบัตร 3%" },
          { sign: "±", label: "ส่วนลด คืนเงิน และปัดเศษ" },
        ],
      },
    ],
    included: [
      "ค่าห้องเดิม นับเต็มจำนวนในวันเช็คอิน",
      "ค่าห้อง Extension นับเต็มจำนวนในวันเริ่มต่อคืน",
      "บริการเสริม ทัวร์ และขายหน้าร้าน นับตามวันที่ขาย",
      "ค่าธรรมเนียม No-Show และยกเลิก เฉพาะยอดที่มีสิทธิ์เก็บจริง",
      "ค่าธรรมเนียมบัตร 3% และปัดเศษเงินสด นับตามวันที่ทำรายการ",
    ],
    excluded: [
      "เงินมัดจำที่ต้องคืนแขก",
      "การจองที่ Void",
      "การจองล่วงหน้า (แยกแสดงในส่วน On-the-books)",
    ],
  },

  collected_revenue: {
    id: "collected_revenue",
    title: "ยอดรับชำระแล้ว",
    summary: "ยอดเงินที่ลูกค้าชำระเข้ามาแล้วจากรายได้ในช่วงวันที่เลือก",
    formulas: [
      {
        kind: "sum",
        result: "ยอดรับชำระแล้ว",
        terms: [
          { label: "OTA" },
          { sign: "+", label: "Cash" },
          { sign: "+", label: "Card" },
          { sign: "+", label: "Transfer" },
        ],
      },
    ],
    excluded: ["ยอดค้างชำระ (Unpaid)", "เงินมัดจำที่ต้องคืนแขก"],
  },

  outstanding_balance: {
    id: "outstanding_balance",
    title: "ยอดค้างชำระ",
    summary: "ยอดรายได้ในช่วงวันที่เลือกที่ยังเก็บเงินไม่ครบ",
    formulas: [
      {
        kind: "sum",
        result: "ยอดค้างชำระ",
        terms: [
          { label: "Total Revenue" },
          { sign: "−", label: "ยอดรับชำระแล้ว" },
        ],
      },
    ],
  },

  occupancy: {
    id: "occupancy",
    title: "Occupancy (อัตราการเข้าพัก)",
    summary:
      "สัดส่วนเตียงที่มีแขกเข้าพักจริง เทียบกับจำนวนเตียงทั้งหมดที่เปิดขาย",
    formulas: [
      {
        kind: "fraction",
        result: "Occupancy",
        numerator: "จำนวน bednights ที่ขายได้",
        denominator: "จำนวนเตียงทั้งหมด × จำนวนวัน",
        multiplier: "× 100%",
      },
    ],
    included: [
      "การจองที่เข้าพักจริง (ห้องส่วนตัวนับเต็มความจุเตียงของห้อง)",
    ],
    excluded: [
      "การจองที่ยกเลิก, No-Show และ Void",
      "ห้องที่ปิดซ่อมบำรุงหรือใช้ภายใน (Room Blocks)",
      "วันที่ยังไม่ถึงหรือยังไม่จบวัน",
    ],
  },

  revpab: {
    id: "revpab",
    title: "RevPAB (รายได้ค่าห้องต่อเตียงพร้อมขาย)",
    summary:
      "รายได้ค่าห้องเฉลี่ยต่อ 1 เตียงที่เปิดขายต่อวัน สะท้อนทั้งราคาขายและอัตราเข้าพักร่วมกัน",
    formulas: [
      {
        kind: "fraction",
        result: "RevPAB",
        numerator: "รายได้ค่าห้องสุทธิ",
        denominator: "จำนวนเตียงทั้งหมด × จำนวนวัน",
      },
    ],
    included: ["ค่าห้องเดิม + Extension หลังหักส่วนลดและคืนเงินค่าห้อง"],
    excluded: [
      "บริการเสริม ทัวร์ และขายหน้าร้าน",
      "ค่าธรรมเนียม No-Show, ยกเลิก, บัตร 3% และปัดเศษ",
    ],
  },

  adr: {
    id: "adr",
    title: "ADR (ราคาขายเฉลี่ยต่อ bednight)",
    summary: "ราคาค่าห้องเฉลี่ยต่อ 1 bednight ที่ขายได้จริง",
    formulas: [
      {
        kind: "fraction",
        result: "ADR",
        numerator: "รายได้ค่าห้องสุทธิ",
        denominator: "จำนวน bednights ที่ขายได้",
      },
    ],
    included: ["ค่าห้องเดิม + Extension หลังหักส่วนลดและคืนเงินค่าห้อง"],
    excluded: [
      "บริการเสริม ทัวร์ ค่าธรรมเนียม No-Show/ยกเลิก และค่าบัตร 3%",
    ],
  },

  performance_trend: {
    id: "performance_trend",
    title: "แนวโน้มผลประกอบการ",
    summary:
      "แสดงแนวโน้มของตัวชี้วัดที่เลือกตามช่วงเวลา โดยแยกผลจริงย้อนหลังออกจากการจองล่วงหน้า",
  },

  revenue_breakdown: {
    id: "revenue_breakdown",
    title: "สัดส่วนรายได้",
    summary:
      "แยกที่มาของ Total Revenue ตามหมวดหมู่ เพื่อให้เห็นว่าแต่ละส่วนทำรายได้กี่บาท",
    formulas: [
      {
        kind: "sum",
        result: "Total Revenue",
        terms: [
          { label: "ค่าห้องเดิม" },
          { sign: "+", label: "ค่าห้อง Extension" },
          { sign: "+", label: "Slow Boat และทัวร์" },
          { sign: "+", label: "บริการเสริมและขายหน้าร้าน" },
          { sign: "+", label: "ค่าธรรมเนียม No-Show/ยกเลิก" },
          { sign: "+", label: "ค่าธรรมเนียมบัตร 3%" },
          { sign: "±", label: "ปรับยอด / คืนเงิน / ปัดเศษ" },
        ],
      },
    ],
  },

  upcoming_occupancy: {
    id: "upcoming_occupancy",
    title: "Occupancy ล่วงหน้า (On-the-Books)",
    summary:
      "สัดส่วนเตียงที่ถูกจองไว้แล้วสำหรับเดือนนี้และอีก 2 เดือนข้างหน้า คำนวณจากการจองที่มีอยู่จริง ไม่ใช่การพยากรณ์",
    formulas: [
      {
        kind: "fraction",
        result: "Occupancy ตามการจอง",
        numerator: "จำนวน bednights ที่จองไว้แล้ว",
        denominator: "จำนวนเตียงทั้งหมด × จำนวนวันของเดือน",
        multiplier: "× 100%",
      },
    ],
  },

  room_revenue: {
    id: "room_revenue",
    title: "รายได้ค่าห้องสุทธิ",
    summary:
      "รายได้จากค่าที่พักเพียงอย่างเดียว ใช้เป็นฐานคำนวณ ADR และ RevPAB",
    formulas: [
      {
        kind: "sum",
        result: "รายได้ค่าห้องสุทธิ",
        terms: [
          { label: "ค่าห้องจากการจองเดิม" },
          { sign: "+", label: "ค่าห้อง Extension" },
          { sign: "−", label: "ส่วนลดและคืนเงินค่าห้อง" },
        ],
      },
    ],
    excluded: [
      "บริการเสริม ทัวร์ และขายหน้าร้าน",
      "ค่าธรรมเนียม No-Show, ยกเลิก, บัตร 3% และปัดเศษ",
    ],
  },

  services_revenue: {
    id: "services_revenue",
    title: "บริการเสริมและทัวร์",
    summary: "รายได้จากบริการเสริมทั้งหมด ทั้งจากแขกที่เข้าพักและลูกค้าหน้าร้าน",
    formulas: [
      {
        kind: "sum",
        result: "รายได้บริการเสริม",
        terms: [
          { label: "ทัวร์และเดินทาง" },
          { sign: "+", label: "เช่ายานพาหนะ" },
          { sign: "+", label: "บริการอื่น ๆ" },
          { sign: "+", label: "ขายหน้าร้าน (แขกนอก)" },
        ],
      },
    ],
  },

  revenue_vs_collected: {
    id: "revenue_vs_collected",
    title: "Total Revenue เทียบยอดรับชำระแล้ว",
    summary: "เปรียบเทียบรายได้ที่เกิดขึ้นกับเงินที่ลูกค้าชำระเข้ามาแล้วในแต่ละช่วง",
  },

  payment_mix: {
    id: "payment_mix",
    title: "สัดส่วนช่องทางชำระเงิน",
    summary: "สัดส่วนเงินที่ได้รับชำระแล้วแยกตาม OTA, Cash, Card และ Transfer",
    formulas: [
      {
        kind: "fraction",
        result: "สัดส่วนช่องทาง",
        numerator: "ยอดรับชำระผ่านช่องทางนั้น",
        denominator: "ยอดรับชำระรวมทุกช่องทาง",
        multiplier: "× 100%",
      },
    ],
  },

  services_breakdown: {
    id: "services_breakdown",
    title: "รายละเอียดบริการเสริมและทัวร์",
    summary: "รายได้และจำนวนครั้งของบริการเสริมแต่ละรายการ เรียงจากยอดขายสูงสุด",
  },

  inventory_performance: {
    id: "inventory_performance",
    title: "ผลประกอบการแยกประเภทห้องพัก",
    summary:
      "แยกวัดผลระหว่างห้องดอร์ม (คิดต่อ bednights) และห้องส่วนตัว (คิดต่อห้อง-คืน) ตามหน่วยขายจริง",
    included: [
      "ห้องดอร์ม (Dorm) วัดด้วย Bed Occupancy และ RevPAB",
      "ห้องส่วนตัว (Private) วัดด้วย Room Occupancy และ RevPAR",
      "การจองที่ผสมทั้งห้องส่วนตัวและห้องดอร์ม แบ่งรายได้ตามสัดส่วนความจุเตียง × จำนวนคืน",
    ],
  },

  inventory_private: {
    id: "inventory_private",
    title: "ห้องส่วนตัว (Private Room)",
    summary: "อัตราเข้าพักและรายได้เฉลี่ยต่อห้อง-คืนของห้องส่วนตัวทั้งหมด",
    formulas: [
      {
        kind: "fraction",
        result: "Room Occupancy",
        numerator: "จำนวนห้อง-คืนที่ขายได้",
        denominator: "จำนวนห้องส่วนตัวทั้งหมด × จำนวนวัน",
        multiplier: "× 100%",
      },
      {
        kind: "fraction",
        result: "RevPAR",
        numerator: "รายได้ค่าห้องส่วนตัวสุทธิ",
        denominator: "จำนวนห้องส่วนตัวทั้งหมด × จำนวนวัน",
      },
    ],
  },

  inventory_dorm: {
    id: "inventory_dorm",
    title: "ห้องดอร์ม (Dorm)",
    summary: "อัตราเข้าพักและรายได้เฉลี่ยต่อ bednight ของห้องดอร์มทั้งหมด",
    formulas: [
      {
        kind: "fraction",
        result: "Bed Occupancy",
        numerator: "จำนวน bednights ที่ขายได้",
        denominator: "จำนวนเตียงห้องดอร์มทั้งหมด × จำนวนวัน",
        multiplier: "× 100%",
      },
      {
        kind: "fraction",
        result: "RevPAB",
        numerator: "รายได้ค่าห้องดอร์มสุทธิ",
        denominator: "จำนวนเตียงห้องดอร์มทั้งหมด × จำนวนวัน",
      },
    ],
  },

  room_groups: {
    id: "room_groups",
    title: "สรุปตามกลุ่มห้องพัก",
    summary:
      "เปรียบเทียบอัตราเข้าพักและรายได้ของแต่ละกลุ่มห้อง เพื่อดูว่าห้องแบบไหนขายดีที่สุด",
    formulas: [
      {
        kind: "fraction",
        result: "Occupancy ของกลุ่มห้อง",
        numerator: "จำนวนหน่วยที่ขายได้ของกลุ่มนั้น",
        denominator: "ความจุของกลุ่มนั้น × จำนวนวัน",
        multiplier: "× 100%",
      },
    ],
  },

  day_of_week: {
    id: "day_of_week",
    title: "แนวโน้มตามวันในสัปดาห์",
    summary:
      "ค่าเฉลี่ย Occupancy และรายได้รายวันแยกตามวันจันทร์ถึงวันอาทิตย์ จากวันที่เสร็จสิ้นแล้ว",
    formulas: [
      {
        kind: "fraction",
        result: "ค่าเฉลี่ยประจำวัน",
        numerator: "ผลรวมของวันนั้นทั้งหมดในช่วงที่เลือก",
        denominator: "จำนวนครั้งที่เกิดวันนั้นในช่วงที่เลือก",
      },
    ],
  },

  room_blocks: {
    id: "room_blocks",
    title: "การปิดห้อง (Room Blocks)",
    summary: "จำนวน bednights ที่ปิดใช้งานชั่วคราว ไม่นับเป็นยอดขายหรือ Occupancy",
  },

  active_bookings: {
    id: "active_bookings",
    title: "การจองที่มีรายได้",
    summary: "จำนวนการจองแบบไม่ซ้ำที่เกิดรายได้ค่าห้องในช่วงวันที่เลือก",
  },

  avg_los: {
    id: "avg_los",
    title: "ระยะเวลาพักเฉลี่ย",
    summary: "จำนวนคืนเข้าพักเฉลี่ยต่อ 1 การจอง",
    formulas: [
      {
        kind: "fraction",
        result: "ระยะเวลาพักเฉลี่ย",
        numerator: "จำนวนคืนเข้าพักรวมทั้งหมด",
        denominator: "จำนวนการจองที่เข้าพักจริง",
      },
    ],
  },

  avg_lead_time: {
    id: "avg_lead_time",
    title: "จองล่วงหน้าเฉลี่ย",
    summary: "จำนวนวันโดยเฉลี่ยที่แขกจองห้องพักล่วงหน้าก่อนวันเช็คอิน",
    formulas: [
      {
        kind: "fraction",
        result: "จองล่วงหน้าเฉลี่ย",
        numerator: "ผลรวม (วันเช็คอิน − วันสร้างการจอง)",
        denominator: "จำนวนการจองที่มีข้อมูลวันสร้าง",
      },
    ],
  },

  cancel_noshow: {
    id: "cancel_noshow",
    title: "อัตรายกเลิกและ No-Show",
    summary: "สัดส่วนการจองที่ไม่ได้เข้าพักจริงเทียบกับการจองทั้งหมดในช่วงนี้",
    formulas: [
      {
        kind: "fraction",
        result: "อัตรายกเลิกและ No-Show",
        numerator: "จำนวนยกเลิก + จำนวน No-Show",
        denominator: "จำนวนการจองทั้งหมด (ไม่รวม Void)",
        multiplier: "× 100%",
      },
    ],
  },

  extension_rate: {
    id: "extension_rate",
    title: "อัตราการต่อคืน",
    summary: "สัดส่วนแขกที่เข้าพักจริงและขออยู่ต่อเพิ่ม",
    formulas: [
      {
        kind: "fraction",
        result: "อัตราการต่อคืน",
        numerator: "จำนวนการจองที่มีการต่อคืน",
        denominator: "จำนวนการจองที่เข้าพักจริง",
        multiplier: "× 100%",
      },
    ],
  },

  channel_performance: {
    id: "channel_performance",
    title: "ผลประกอบการตามช่องทาง",
    summary:
      "เปรียบเทียบยอดจอง รายได้ค่าห้องสุทธิ ราคาเฉลี่ยต่อคืน และสัดส่วนรายได้ของแต่ละช่องทาง",
    formulas: [
      {
        kind: "fraction",
        result: "ADR ของช่องทาง",
        numerator: "รายได้ค่าห้องสุทธิของช่องทางนั้น",
        denominator: "จำนวนคืนเข้าพักรวมของช่องทางนั้น",
      },
      {
        kind: "fraction",
        result: "สัดส่วนรายได้ช่องทาง",
        numerator: "รายได้ค่าห้องสุทธิของช่องทางนั้น",
        denominator: "รายได้ค่าห้องสุทธิรวมทุกช่องทาง",
        multiplier: "× 100%",
      },
    ],
  },

  channel_comparison: {
    id: "channel_comparison",
    title: "เปรียบเทียบรายได้ตามช่องทาง",
    summary: "เปรียบเทียบรายได้ค่าห้องสุทธิของแต่ละช่องทางกับช่วงก่อนหน้าหรือปีที่แล้ว",
  },

  los_distribution: {
    id: "los_distribution",
    title: "การกระจายจำนวนคืนเข้าพัก",
    summary: "จำนวนและสัดส่วนการจองแยกตามความยาวการเข้าพัก",
  },

  guest_origins: {
    id: "guest_origins",
    title: "สัญชาติแขก",
    summary: "อันดับสัญชาติของแขกที่เข้าพัก โดยไม่เปิดเผยข้อมูลส่วนบุคคล",
  },
};

export const ANALYTICS_MONTH_OUTLOOK_GUIDES: Partial<
  Record<AnalyticsMetricGuideId, Pick<AnalyticsMetricGuide, "summary" | "included" | "excluded">>
> = {
  total_revenue: {
    summary: "รายได้จริงถึงวันที่ปิดแล้ว รวมกับมูลค่าการจองที่มีอยู่สำหรับวันที่เหลือของเดือน",
    included: ANALYTICS_METRIC_GUIDES.total_revenue.included,
    excluded: ["เงินมัดจำที่ต้องคืนแขก", "การจองที่ Void", "ยอดคาดการณ์จากการจองที่ยังไม่มี"],
  },
  occupancy: {
    summary: "คืนเตียงที่ขายแล้วและจองไว้ เทียบกับคืนเตียงพร้อมขายทั้งเดือน",
    included: ["การเข้าพักจริงและการจองล่วงหน้าที่มีอยู่ (ห้องส่วนตัวนับเต็มความจุเตียงของห้อง)"],
    excluded: ["การจองที่ยกเลิก, No-Show และ Void", "ห้องที่ปิดซ่อมบำรุงหรือใช้ภายใน (Room Blocks)"],
  },
  adr: {
    summary: "รายได้ค่าห้องสุทธิทั้งเดือนต่อคืนเตียงที่ขายแล้วหรือจองไว้",
    included: ANALYTICS_METRIC_GUIDES.adr.included,
    excluded: ANALYTICS_METRIC_GUIDES.adr.excluded,
  },
};
