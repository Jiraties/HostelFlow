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
  purpose?: string;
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
    purpose: "ใช้วัดขนาดยอดขายรวมและเทียบผลงานระหว่างช่วงเวลา",
    summary:
      "รวมรายได้ทั้งหมดที่โฮสเทลทำได้จริงในช่วงวันที่เลือก ทั้งที่เก็บเงินแล้วและยังค้างชำระ",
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
    purpose: "ใช้วัดว่าขายเตียงได้เต็มความจุแค่ไหน เพื่อวางแผนปรับราคาหรือเติมห้องว่าง",
    summary:
      "คำนวณจากสัดส่วนเตียงที่มีแขกเข้าพักจริงเทียบกับจำนวนเตียงทั้งหมดที่เปิดขาย",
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
    purpose: "ใช้วัดความคุ้มค่าในการสร้างรายได้ของแต่ละเตียง และเทียบผลงานโดยรวมได้แม่นยำกว่าดู ADR หรือ Occupancy แยกกัน",
    summary:
      "ตัวเลขจะสูงขึ้นเมื่อขายได้แพงขึ้นหรือเตียงเต็มขึ้น โดยคิดจากรายได้ค่าห้องสุทธิเฉลี่ยต่อ 1 เตียงที่เปิดขายต่อวัน",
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
    purpose: "ใช้ดูว่าช่วงนี้ขายห้องได้ราคาสูงหรือต่ำลง และตรวจสอบผลของการปรับราคาหรือส่วนลด",
    summary:
      "คำนวณจากรายได้ค่าห้องสุทธิเฉลี่ยต่อ 1 bednight ที่ขายได้จริง",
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
    purpose: "ช่วยให้เห็นว่าธุรกิจพึ่งพารายได้จากหมวดไหนมากที่สุด และมองหาโอกาสเพิ่มยอดขายในหมวดอื่น",
    summary:
      "แยกที่มาของ Total Revenue ตามประเภทบริการ ตั้งแต่ค่าห้องเดิม การต่อคืน ทัวร์ ไปจนถึงบริการเสริม",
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
    title: "แนวโน้ม Occupancy อนาคต",
    purpose: "ช่วยวางแผนปรับราคา จัดโปรโมชันช่วงที่ยังว่าง หรือเตรียมกำลังคนให้เหมาะกับช่วงที่ใกล้เต็ม",
    summary:
      "คำนวณจากยอดจองที่มีอยู่จริงสำหรับเดือนนี้และอีก 2 เดือนข้างหน้า ไม่ใช่การพยากรณ์",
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
    purpose: "ใช้ประเมินผลงานการขายห้องพักโดยตรงโดยไม่ปนกับทัวร์หรือบริการเสริม",
    summary:
      "รวมเฉพาะค่าห้องเดิมและ Extension หลังหักส่วนลดและคืนเงินค่าห้อง และใช้เป็นฐานคำนวณ ADR กับ RevPAB",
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
    purpose: "ช่วยเทียบความคุ้มค่าระหว่างห้องดอร์มและห้องส่วนตัว เพื่อวางแผนตั้งราคาให้เหมาะกับแต่ละประเภท",
    summary:
      "แยกวัดผลตามหน่วยขายจริง โดยห้องดอร์มคิดต่อ bednights และห้องส่วนตัวคิดต่อ room-nights",
    included: [
      "ห้องดอร์ม (Dorm) วัดด้วย Bed Occupancy และ RevPAB",
      "ห้องส่วนตัว (Private) วัดด้วย Room Occupancy และ RevPAR",
      "การจองที่ผสมทั้งห้องส่วนตัวและห้องดอร์ม แบ่งรายได้ตามสัดส่วนความจุเตียง × จำนวนคืน",
    ],
  },

  inventory_private: {
    id: "inventory_private",
    title: "ห้องส่วนตัว (Private Room)",
    purpose: "ช่วยดูว่าห้องส่วนตัวขายเต็มและตั้งราคาได้คุ้มค่าหรือไม่",
    summary:
      "วัดจากอัตราเข้าพักต่อห้อง (Room Occupancy) และรายได้ค่าห้องเฉลี่ยต่อห้องที่เปิดขาย (RevPAR)",
    formulas: [
      {
        kind: "fraction",
        result: "Room Occupancy",
        numerator: "จำนวน room-nights ที่ขายได้",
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
    purpose: "ช่วยดูว่าเตียงดอร์มถูกใช้งานคุ้มค่าและตั้งราคาได้เหมาะสมหรือไม่",
    summary:
      "วัดจากอัตราเข้าพักต่อเตียง (Bed Occupancy) และรายได้ค่าห้องเฉลี่ยต่อเตียงที่เปิดขาย (RevPAB)",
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
    purpose: "ช่วยดูว่าห้องแบบไหนขายดีมีโอกาสปรับราคาขึ้น หรือแบบไหนควรกระตุ้นยอดขาย",
    summary:
      "เปรียบเทียบอัตราเข้าพักและรายได้รวมของแต่ละกลุ่มห้องในช่วงเวลาที่เลือก",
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
    purpose: "ช่วยวางแผนตั้งราคาแยกวันหรือจัดโปรโมชันเติมวันว่าง",
    summary:
      "แสดงค่าเฉลี่ย Occupancy และรายได้รายวันแยกตามวันจันทร์ถึงวันอาทิตย์ จากวันที่เสร็จสิ้นแล้ว",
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
    purpose: "ช่วยวางแผนโปรโมชันพักยาวและประเมินภาระงานเช็คอินกับทำความสะอาด",
    summary: "คำนวณจากจำนวนคืนเข้าพักเฉลี่ยต่อ 1 การจองที่เข้าพักจริง",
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
    purpose: "ช่วยจับจังหวะเปิดขาย ปรับราคา หรือยิงโปรโมชันให้ทันช่วงที่แขกกำลังตัดสินใจจอง",
    summary: "คำนวณจากจำนวนวันเฉลี่ยระหว่างวันสร้างการจองถึงวันเช็คอิน",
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
    purpose: "ใช้ประเมินความเสี่ยงรายได้ที่หลุดไป และทบทวนเงื่อนไขการยกเลิกหรือการเก็บมัดจำ",
    summary: "คำนวณจากสัดส่วนการจองที่ยกเลิกและไม่มาเข้าพักเทียบกับการจองทั้งหมดในช่วงนี้",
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
    purpose: "สะท้อนความพึงพอใจของแขกและเป็นรายได้เพิ่มที่ไม่เสียค่าคอมมิชชัน OTA",
    summary: "คำนวณจากสัดส่วนแขกที่เข้าพักจริงแล้วขออยู่ต่อเพิ่ม",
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
    purpose: "ช่วยเทียบคุณภาพของแต่ละช่องทาง เพื่อลดการพึ่งพาช่องทางเดียวและเน้นช่องทางที่ทำกำไรดีกว่า",
    summary:
      "เปรียบเทียบจำนวนการจอง รายได้ค่าห้องสุทธิ ราคาเฉลี่ยต่อคืน (ADR) และสัดส่วนรายได้ของแต่ละช่องทาง",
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
  Record<
    AnalyticsMetricGuideId,
    Pick<AnalyticsMetricGuide, "purpose" | "summary" | "included" | "excluded">
  >
> = {
  total_revenue: {
    purpose: "ช่วยให้เห็นภาพรวมรายได้ทั้งเดือนตั้งแต่ยังไม่ปิดเดือน",
    summary:
      "รวมรายได้จริงที่ผ่านมาเข้ากับมูลค่าการจองที่มีอยู่แล้วสำหรับวันที่เหลือของเดือน",
    included: ANALYTICS_METRIC_GUIDES.total_revenue.included,
    excluded: ["เงินมัดจำที่ต้องคืนแขก", "การจองที่ Void", "ยอดคาดการณ์จากการจองที่ยังไม่มี"],
  },
  occupancy: {
    purpose: "ช่วยวางแผนปรับราคาหรือเติมห้องว่างสำหรับวันที่เหลือของเดือน",
    summary:
      "รวมคืนเตียงที่ขายแล้วกับการจองที่มีอยู่แล้วเทียบกับคืนเตียงพร้อมขายทั้งเดือน",
    included: ["การเข้าพักจริงและการจองล่วงหน้าที่มีอยู่ (ห้องส่วนตัวนับเต็มความจุเตียงของห้อง)"],
    excluded: ["การจองที่ยกเลิก, No-Show และ Void", "ห้องที่ปิดซ่อมบำรุงหรือใช้ภายใน (Room Blocks)"],
  },
  adr: {
    purpose: "ช่วยประเมินระดับราคาขายเฉลี่ยทั้งเดือนเพื่อปรับกลยุทธ์ราคาสำหรับวันที่เหลือ",
    summary:
      "คำนวณจากรายได้ค่าห้องสุทธิทั้งเดือนต่อคืนเตียงที่ขายแล้วหรือจองไว้",
    included: ANALYTICS_METRIC_GUIDES.adr.included,
    excluded: ANALYTICS_METRIC_GUIDES.adr.excluded,
  },
};
