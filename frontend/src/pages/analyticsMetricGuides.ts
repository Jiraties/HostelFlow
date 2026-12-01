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
  subtitle?: string;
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
    subtitle: "เกณฑ์รับรู้รายได้หลักของโฮสเทล",
    summary:
      "รายได้ทั้งหมดที่ธุรกิจสร้างได้ในช่วงวันที่เลือก ไม่ว่าจะเก็บเงินแล้วหรือยังค้างชำระ โดยใช้เกณฑ์เดียวกับหน้า Home, Financial Breakdown และไฟล์ส่งออก Excel",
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
      "ค่าห้องเดิม นับเต็มจำนวนในวันเช็คอิน (ไม่แบ่งข้ามเดือน)",
      "ค่าห้องขยายคืน (Extension) นับเต็มจำนวนในวันเริ่มช่วงขยายคืน",
      "บริการเสริม ทัวร์ และขายหน้าร้าน นับตามวันที่ทำรายการ (เป็นยอดส่วนแบ่งของโฮสเทลแล้ว)",
      "ค่าธรรมเนียม No-Show และค่าธรรมเนียมยกเลิก เฉพาะยอดที่โฮสเทลมีสิทธิ์เก็บจริง",
      "ค่าธรรมเนียมบัตร 3% และยอดปัดเศษเงินสด (+/-) นับตามวันที่ทำรายการ",
    ],
    excluded: [
      "เงินมัดจำที่ต้องคืนให้แขก (Deposit และ Deposit Refund)",
      "การจองที่ถูกยกเลิกระบบ (Void)",
      "การจองในอนาคต (แยกแสดงในส่วน On-the-books ต่างหาก)",
    ],
  },

  collected_revenue: {
    id: "collected_revenue",
    title: "ยอดรับชำระแล้ว (Collected Revenue)",
    subtitle: "เงินที่เก็บได้จริงจากรายได้ในช่วงนี้",
    summary:
      "ส่วนของ Total Revenue ในช่วงวันที่เลือกที่ได้รับชำระเงินเรียบร้อยแล้วผ่านช่องทาง OTA, เงินสด, บัตรเครดิต หรือโอนเงิน",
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
      {
        kind: "fraction",
        result: "อัตราการเก็บเงิน",
        numerator: "ยอดรับชำระแล้ว",
        denominator: "Total Revenue",
        multiplier: "× 100%",
      },
    ],
    excluded: [
      "ยอดค้างชำระ (Unpaid)",
      "เงินมัดจำที่ต้องคืนให้แขก",
    ],
  },

  outstanding_balance: {
    id: "outstanding_balance",
    title: "ยอดค้างชำระ (Outstanding Balance)",
    subtitle: "ยอดรายได้ในช่วงนี้ที่ยังไม่ได้รับเงิน",
    summary:
      "ส่วนของ Total Revenue ในช่วงวันที่เลือกที่ยังมีสถานะเป็น Unpaid หรือยังเก็บเงินไม่ครบ ค่ายิ่งต่ำยิ่งดี",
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
    notes: [
      "หากยอดค้างชำระลดลงเมื่อเทียบกับช่วงก่อนหน้า ระบบจะแสดงสีเขียวเพราะหมายถึงเก็บเงินได้ครบขึ้น",
    ],
  },

  occupancy: {
    id: "occupancy",
    title: "Occupancy (อัตราการเข้าพัก)",
    subtitle: "สัดส่วนเตียงที่ขายได้เทียบกับเตียงทั้งหมด",
    summary:
      "แสดงว่าในช่วงวันที่เสร็จสิ้นแล้ว มีเตียงถูกเข้าพักคิดเป็นกี่เปอร์เซ็นต์ของความจุเตียงทั้งหมดของโฮสเทล",
    formulas: [
      {
        kind: "fraction",
        result: "Occupancy",
        numerator: "จำนวนเตียง-คืนที่ขายได้",
        denominator: "จำนวนเตียงทั้งหมด × จำนวนวัน",
        multiplier: "× 100%",
      },
    ],
    included: [
      "การจองที่เข้าพักจริงและที่ยังไม่ถูกยกเลิก (ห้องส่วนตัวนับเต็มความจุเตียงของห้องนั้น)",
    ],
    excluded: [
      "การจองที่ยกเลิก (Cancelled), No-Show และ Void",
      "ห้องที่ปิดซ่อมบำรุงหรือใช้ภายใน (Room Blocks) ไม่นับเป็นยอดขาย",
      "วันที่ยังไม่ถึงหรือยังไม่จบวัน (เพื่อไม่ให้วันอนาคตดึงค่าเฉลี่ยลง)",
    ],
  },

  revpab: {
    id: "revpab",
    title: "RevPAB (รายได้ค่าห้องต่อเตียงพร้อมขาย)",
    subtitle: "Revenue Per Available Bed",
    summary:
      "ตัวชี้วัดที่รวมทั้งราคาขายและอัตราเข้าพักเข้าด้วยกัน บอกว่าโดยเฉลี่ยแล้วเตียง 1 เตียงที่เปิดขายทำรายได้ค่าห้องได้วันละกี่บาท",
    formulas: [
      {
        kind: "fraction",
        result: "RevPAB",
        numerator: "รายได้ค่าห้องสุทธิ",
        denominator: "จำนวนเตียงทั้งหมด × จำนวนวัน",
      },
    ],
    included: [
      "รายได้ค่าห้องสุทธิ (ค่าห้องเดิม + Extension − ส่วนลดและคืนเงินค่าห้อง)",
    ],
    excluded: [
      "บริการเสริม ทัวร์ และขายหน้าร้าน",
      "ค่าธรรมเนียม No-Show, ค่าธรรมเนียมยกเลิก, ค่าธรรมเนียมบัตร 3% และปัดเศษ",
    ],
  },

  adr: {
    id: "adr",
    title: "ADR (ราคาขายเฉลี่ยต่อเตียง-คืน)",
    subtitle: "Average Daily Rate",
    summary:
      "ราคาค่าห้องเฉลี่ยต่อ 1 เตียง-คืนที่ขายได้จริง ช่วยให้เห็นว่าราคาขายเฉลี่ยในช่วงนี้สูงหรือต่ำกว่าช่วงก่อนหน้า",
    formulas: [
      {
        kind: "fraction",
        result: "ADR",
        numerator: "รายได้ค่าห้องสุทธิ",
        denominator: "จำนวนเตียง-คืนที่ขายได้",
      },
    ],
    included: [
      "รายได้ค่าห้องสุทธิ (ค่าห้องเดิม + Extension − ส่วนลดและคืนเงินค่าห้อง)",
    ],
    excluded: [
      "บริการเสริม ทัวร์ ค่าธรรมเนียม No-Show/ยกเลิก และค่าธรรมเนียมบัตร 3% เพื่อไม่ให้ราคาห้องเฉลี่ยบิดเบือน",
    ],
  },

  performance_trend: {
    id: "performance_trend",
    title: "แนวโน้มผลประกอบการ",
    subtitle: "กราฟแสดงการเปลี่ยนแปลงตามช่วงเวลา",
    summary:
      "แสดงแนวโน้มทีละตัวชี้วัด (Total Revenue, Occupancy, ADR หรือ RevPAB) บนแกนตั้งเดียวเพื่อให้อ่านง่าย และแยกข้อมูลจริงย้อนหลังออกจากการจองอนาคตอย่างชัดเจน",
    notes: [
      "แท่งหรือเส้นทึบ = ผลประกอบการจริงของวันที่เสร็จสิ้นแล้ว",
      "แท่งหรือเส้นประสีฟ้า = ยอดการจองที่มีอยู่แล้วในอนาคต (On-the-books)",
      "เส้นประสีเทา = ช่วงเปรียบเทียบ (ช่วงก่อนหน้าหรือปีที่แล้ว) เฉพาะจำนวนวันที่เท่ากัน",
      "ความละเอียดของแกนเวลาจะปรับอัตโนมัติ: ไม่เกิน 31 วันแสดงรายวัน, 2–3 เดือนแสดงรายสัปดาห์, มากกว่า 3 เดือนแสดงรายเดือน",
    ],
  },

  revenue_breakdown: {
    id: "revenue_breakdown",
    title: "สัดส่วนรายได้",
    subtitle: "แยกที่มาของ Total Revenue ตามหมวดหมู่",
    summary:
      "แสดงองค์ประกอบทั้งหมดของ Total Revenue แยกตามหมวดหมู่มาตรฐาน โดยผลรวมของทุกรายการจะเท่ากับ Total Revenue พอดีถึงหลักสตางค์",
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
    notes: [
      "วงแหวนกราฟแสดงเฉพาะรายการที่มียอดบวก ส่วนรายการที่มียอดติดลบ (เช่น คืนเงินหรือปัดเศษลง) จะแสดงเป็นตัวเลขติดลบในรายการด้านข้าง",
      "สามารถคลิกที่วงแหวนหรือปุ่มดูรายละเอียดจริงเพื่อเปิดดูรายการธุรกรรมทั้งหมดได้",
    ],
  },

  upcoming_occupancy: {
    id: "upcoming_occupancy",
    title: "Occupancy ล่วงหน้า (On-the-Books)",
    subtitle: "อัตราการเข้าพักจากการจองที่มีอยู่จริง ณ วันนี้",
    summary:
      "แสดงปริมาณห้องและเตียงที่ถูกจองไว้แล้วสำหรับเดือนปัจจุบันและอีก 2 เดือนข้างหน้า คำนวณจากการจองที่มีอยู่ในระบบจริง ไม่ใช่ตัวเลขพยากรณ์",
    formulas: [
      {
        kind: "fraction",
        result: "Occupancy ตามการจอง",
        numerator: "จำนวนเตียง-คืนที่จองไว้แล้ว",
        denominator: "จำนวนเตียงทั้งหมด × จำนวนวันของเดือน",
        multiplier: "× 100%",
      },
    ],
    notes: [
      "อ้างอิงตามวันที่ปัจจุบันในเวลาประเทศไทย (Asia/Bangkok) และแยกอิสระจากตัวกรองช่วงเวลาย้อนหลังด้านบน",
      "สำหรับเดือนปัจจุบัน จะแสดงอัตราการจองของวันที่เหลือในเดือนนี้เป็นหลัก พร้อมระบุยอดทั้งเดือนไว้ด้านล่าง",
    ],
  },

  room_revenue: {
    id: "room_revenue",
    title: "รายได้ค่าห้องสุทธิ",
    subtitle: "ฐานคำนวณของ ADR และ RevPAB",
    summary:
      "รายได้จากค่าที่พักเพียงอย่างเดียว ทั้งจากการจองเดิมและการต่อคืน หลังหักส่วนลดและคืนเงินค่าห้องแล้ว",
    formulas: [
      {
        kind: "sum",
        result: "รายได้ค่าห้องสุทธิ",
        terms: [
          { label: "ค่าห้องจากการจองเดิม" },
          { sign: "+", label: "ค่าห้อง Extension" },
          { sign: "−", label: "ส่วนลด / คืนเงิน / ปิดยอดค่าห้อง" },
        ],
      },
    ],
    excluded: [
      "บริการเสริม ทัวร์ และขายหน้าร้าน",
      "ค่าธรรมเนียม No-Show, ค่าธรรมเนียมยกเลิก, ค่าธรรมเนียมบัตร 3% และปัดเศษเงินสด",
    ],
  },

  services_revenue: {
    id: "services_revenue",
    title: "บริการเสริมและทัวร์",
    subtitle: "รายได้นอกเหนือจากค่าห้องพัก",
    summary:
      "รวมรายได้จากบริการเสริมทั้งหมดที่ขายให้ทั้งแขกที่เข้าพักและลูกค้าทั่วไป (ขายหน้าร้าน) โดยนับตามวันที่บันทึกรายการขาย",
    formulas: [
      {
        kind: "sum",
        result: "รายได้บริการเสริม",
        terms: [
          { label: "ทัวร์และเดินทาง (เช่น Slow Boat)" },
          { sign: "+", label: "เช่ายานพาหนะ" },
          { sign: "+", label: "บริการอื่น ๆ (ซักรีด ผ้าเช็ดตัว ฯลฯ)" },
          { sign: "+", label: "ขายหน้าร้าน (แขกนอก)" },
        ],
      },
    ],
    notes: [
      "รายการทัวร์และ Slow Boat บันทึกเป็นยอดรายได้ส่วนแบ่งของโฮสเทลอยู่แล้ว จึงไม่มีการหักค่าคอมมิชชันซ้ำ",
    ],
  },

  revenue_vs_collected: {
    id: "revenue_vs_collected",
    title: "Total Revenue เทียบยอดรับชำระแล้ว",
    subtitle: "เปรียบเทียบรายได้ที่เกิดขึ้นกับเงินที่เก็บได้แล้ว",
    summary:
      "ช่วยให้เห็นช่องว่างระหว่างยอดรายได้ที่เกิดขึ้นจริงในแต่ละวันหรือแต่ละเดือน (Total Revenue) กับยอดเงินที่ลูกค้าชำระเข้ามาแล้ว",
    notes: [
      "หากแท่งสีเขียว (รับชำระแล้ว) ต่ำกว่าแท่งสีฟ้า (Total Revenue) แปลว่ายังมีรายการที่ค้างชำระ (Unpaid) อยู่ในช่วงนั้น",
    ],
  },

  payment_mix: {
    id: "payment_mix",
    title: "สัดส่วนช่องทางชำระเงิน",
    subtitle: "แยกเฉพาะยอดที่รับชำระเงินแล้ว",
    summary:
      "แสดงสัดส่วนเงินที่ได้รับชำระแล้วแยกตาม 4 ช่องทางหลัก ได้แก่ OTA, Cash, Card และ Transfer โดยไม่นำยอดค้างชำระมารวมในสัดส่วน",
    formulas: [
      {
        kind: "fraction",
        result: "สัดส่วนช่องทาง",
        numerator: "ยอดรับชำระผ่านช่องทางนั้น",
        denominator: "ยอดรับชำระรวมทุกช่องทาง",
        multiplier: "× 100%",
      },
    ],
    notes: [
      "ยอดค้างชำระ (Unpaid) ถูกแยกแสดงเป็นกล่องสถานะด้านล่างเพื่อไม่ให้สับสนกับช่องทางรับเงิน",
    ],
  },

  services_breakdown: {
    id: "services_breakdown",
    title: "รายละเอียดบริการเสริมและทัวร์",
    subtitle: "จัดอันดับรายการขายดี",
    summary:
      "แยกรายได้และจำนวนครั้งของบริการเสริมแต่ละประเภท รวมทั้งที่ขายใน Booking และที่ขายหน้าร้านให้แขกนอก เรียงจากยอดสูงสุดไปต่ำสุด",
    formulas: [
      {
        kind: "fraction",
        result: "สัดส่วนรายได้บริการ",
        numerator: "รายได้ของรายการนั้น",
        denominator: "รายได้บริการเสริมรวมทั้งหมด",
        multiplier: "× 100%",
      },
    ],
  },

  inventory_performance: {
    id: "inventory_performance",
    title: "ผลประกอบการแยกประเภทห้องพัก",
    subtitle: "เปรียบเทียบห้องรวม (Dorm) และห้องส่วนตัว (Private)",
    summary:
      "แยกวัดประสิทธิภาพระหว่างห้องรวมและห้องส่วนตัวตามหน่วยขายจริงของแต่ละประเภท เพื่อไม่ให้หน่วยนับปะปนกัน",
    notes: [
      "ห้องรวม (Dorm) ใช้หน่วย เตียง-คืน (bed-nights) และวัดด้วย RevPAB",
      "ห้องส่วนตัว (Private) ใช้หน่วย ห้อง-คืน (room-nights) และวัดด้วย RevPAR",
      "หากการจองเดียวมีทั้งห้องส่วนตัวและห้องรวม ระบบจะแบ่งรายได้ตามสัดส่วนความจุเตียง × จำนวนคืน เนื่องจากไม่ได้บันทึกราคาแยกต่อห้อง",
    ],
  },

  inventory_private: {
    id: "inventory_private",
    title: "ห้องส่วนตัว (Private Room)",
    subtitle: "วัดผลต่อห้อง-คืน (Room-Nights)",
    summary:
      "สรุปอัตราเข้าพักและรายได้เฉลี่ยของห้องส่วนตัวทั้งหมด โดยคิดจากจำนวนห้องที่ขายได้เทียบกับจำนวนห้องพร้อมขาย",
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
    title: "ห้องรวม (Dormitory)",
    subtitle: "วัดผลต่อเตียง-คืน (Bed-Nights)",
    summary:
      "สรุปอัตราเข้าพักและรายได้เฉลี่ยของเตียงในห้องรวมทั้งหมด โดยคิดจากจำนวนเตียงที่ขายได้เทียบกับจำนวนเตียงพร้อมขาย",
    formulas: [
      {
        kind: "fraction",
        result: "Bed Occupancy",
        numerator: "จำนวนเตียง-คืนที่ขายได้",
        denominator: "จำนวนเตียงห้องรวมทั้งหมด × จำนวนวัน",
        multiplier: "× 100%",
      },
      {
        kind: "fraction",
        result: "RevPAB",
        numerator: "รายได้ค่าห้องรวมสุทธิ",
        denominator: "จำนวนเตียงห้องรวมทั้งหมด × จำนวนวัน",
      },
    ],
  },

  room_groups: {
    id: "room_groups",
    title: "สรุปตามกลุ่มห้องพัก",
    subtitle: "เปรียบเทียบประสิทธิภาพรายห้องและรายดอร์ม",
    summary:
      "แสดง Occupancy จำนวนที่ขายได้ รายได้ค่าห้อง และอัตราเฉลี่ย (RevPAR สำหรับห้องส่วนตัว / RevPAB สำหรับห้องรวม) ของแต่ละกลุ่มห้องพัก",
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
    subtitle: "เปรียบเทียบวันจันทร์ถึงวันอาทิตย์",
    summary:
      "คำนวณค่าเฉลี่ยของ Occupancy และรายได้รายวันแยกตามแต่ละวันในสัปดาห์ ช่วยให้เห็นว่าวันไหนขายดีหรือวันไหนควรทำโปรโมชัน",
    formulas: [
      {
        kind: "fraction",
        result: "ค่าเฉลี่ยประจำวันในสัปดาห์",
        numerator: "ผลรวมค่าของวันนั้นทั้งหมดในช่วงที่เลือก",
        denominator: "จำนวนครั้งที่เกิดวันนั้นในช่วงที่เลือก",
      },
    ],
    notes: [
      "คำนวณเฉพาะวันที่เสร็จสิ้นแล้วเท่านั้น เพื่อไม่ให้วันอนาคตที่ยังไม่มีการจองดึงค่าเฉลี่ยลง",
    ],
  },

  room_blocks: {
    id: "room_blocks",
    title: "การปิดห้อง (Room Blocks)",
    subtitle: "จำนวนเตียง-คืนที่ถูกปิดใช้งานชั่วคราว",
    summary:
      "สรุปจำนวนเตียง-คืนที่ถูกปิดไม่ให้จองชั่วคราว แยกตามเหตุผล เช่น ซ่อมบำรุง ทำความสะอาด ใช้ภายใน หรือกั๊กห้องชั่วคราว",
    formulas: [
      {
        kind: "sum",
        result: "Blocked เตียง-คืน",
        terms: [{ label: "จำนวนเตียงที่ปิด × จำนวนคืนที่ปิด" }],
      },
    ],
    notes: [
      "Room Blocks เป็นข้อมูลประกอบการบริหารเท่านั้น ไม่ถูกนับเป็นยอดขายหรือ Occupancy",
    ],
  },

  active_bookings: {
    id: "active_bookings",
    title: "การจองที่มีรายได้",
    subtitle: "จำนวน Booking ที่เกิดรายได้ค่าห้องในช่วงนี้",
    summary:
      "นับจำนวนรหัสการจอง (Booking ID) แบบไม่ซ้ำ ที่มีรายการค่าห้องหรือ Extension เริ่มในช่วงวันที่เลือก",
    excluded: [
      "การจองที่ยกเลิก (Cancelled), No-Show และ Void",
      "รายการขายหน้าร้านที่ไม่ได้เปิด Booking",
    ],
  },

  avg_los: {
    id: "avg_los",
    title: "ระยะเวลาพักเฉลี่ย (Avg. Length of Stay)",
    subtitle: "จำนวนคืนเข้าพักเฉลี่ยต่อ 1 การจอง",
    summary:
      "บอกได้ว่าโดยเฉลี่ยแล้วแขก 1 การจองเข้าพักที่โฮสเทลกี่คืน",
    formulas: [
      {
        kind: "fraction",
        result: "ระยะเวลาพักเฉลี่ย",
        numerator: "จำนวนคืนเข้าพักรวมของการจองทั้งหมด",
        denominator: "จำนวนการจองที่เข้าพักจริง",
      },
    ],
  },

  avg_lead_time: {
    id: "avg_lead_time",
    title: "จองล่วงหน้าเฉลี่ย (Avg. Lead Time)",
    subtitle: "จำนวนวันก่อนเช็คอินที่แขกทำการจอง",
    summary:
      "วัดระยะเวลาระหว่างวันที่สร้างการจองกับวันที่เช็คอิน ช่วยให้วางแผนปรับราคาและโปรโมชันล่วงหน้าได้ตรงจังหวะ",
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
    subtitle: "สัดส่วนการจองที่ไม่ได้เข้าพักจริง",
    summary:
      "แสดงสัดส่วนของการจองที่ถูกยกเลิกหรือแขกไม่มาเข้าพัก เทียบกับการจองทั้งหมดที่มีกำหนดเช็คอินในช่วงนี้ ค่ายิ่งต่ำยิ่งดี",
    formulas: [
      {
        kind: "fraction",
        result: "อัตรายกเลิกและ No-Show",
        numerator: "จำนวนการจองยกเลิก + จำนวน No-Show",
        denominator: "จำนวนการจองทั้งหมด (ไม่รวม Void)",
        multiplier: "× 100%",
      },
    ],
  },

  extension_rate: {
    id: "extension_rate",
    title: "อัตราการต่อคืน (Extension Rate)",
    subtitle: "สัดส่วนแขกที่ขออยู่ต่อเพิ่ม",
    summary:
      "แสดงว่าแขกที่เข้าพักจริงมีกี่เปอร์เซ็นต์ที่ขยายเวลาเข้าพักเพิ่มเติม ช่วยสะท้อนความพึงพอใจของแขก",
    formulas: [
      {
        kind: "fraction",
        result: "อัตราการต่อคืน",
        numerator: "จำนวนการจองที่มีรายการ Extension",
        denominator: "จำนวนการจองที่เข้าพักจริง",
        multiplier: "× 100%",
      },
    ],
  },

  channel_performance: {
    id: "channel_performance",
    title: "ผลประกอบการตามช่องทาง",
    subtitle: "เปรียบเทียบ Booking.com, Hostelworld, Walk-In ฯลฯ",
    summary:
      "สรุปจำนวนการจอง รายได้ค่าห้องสุทธิ ราคาเฉลี่ยต่อคืน จำนวนคืนเฉลี่ย อัตรายกเลิก และสัดส่วนรายได้ของแต่ละช่องทางขาย",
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
    notes: [
      "คิดเฉพาะรายได้ค่าห้องสุทธิ (รวม Extension) ไม่รวมบริการเสริมและค่าธรรมเนียมอื่น ๆ",
    ],
  },

  channel_comparison: {
    id: "channel_comparison",
    title: "เปรียบเทียบรายได้ตามช่องทาง",
    subtitle: "เทียบช่วงที่เลือกกับช่วงเปรียบเทียบ",
    summary:
      "เปรียบเทียบรายได้ค่าห้องสุทธิของแต่ละช่องทางขายระหว่างช่วงที่เลือกกับช่วงก่อนหน้าหรือปีที่แล้ว เพื่อให้เห็นว่าช่องทางไหนโตขึ้นหรือลดลง",
  },

  los_distribution: {
    id: "los_distribution",
    title: "การกระจายจำนวนคืนเข้าพัก",
    subtitle: "แบ่งกลุ่มตามความยาวการเข้าพัก",
    summary:
      "จัดกลุ่มการจองที่เข้าพักจริงออกเป็น 4 ช่วง (1 คืน, 2–3 คืน, 4–6 คืน และ 7+ คืน) เพื่อให้เห็นพฤติกรรมการเข้าพักหลักของแขก",
    formulas: [
      {
        kind: "fraction",
        result: "สัดส่วนแต่ละกลุ่ม",
        numerator: "จำนวนการจองในกลุ่มนั้น",
        denominator: "จำนวนการจองที่เข้าพักทั้งหมด",
        multiplier: "× 100%",
      },
    ],
  },

  guest_origins: {
    id: "guest_origins",
    title: "สัญชาติแขก",
    subtitle: "ข้อมูลรวมแบบไม่ระบุตัวตน",
    summary:
      "แสดง 10 อันดับสัญชาติของแขกที่เข้าพักมากที่สุด พร้อมอัตราความครบถ้วนของการบันทึกข้อมูลสัญชาติในระบบ",
    formulas: [
      {
        kind: "fraction",
        result: "อัตราความครบถ้วนของข้อมูล",
        numerator: "จำนวนการจองที่บันทึกสัญชาติแล้ว",
        denominator: "จำนวนการจองที่เข้าพักทั้งหมด",
        multiplier: "× 100%",
      },
    ],
    notes: [
      "แสดงเฉพาะสถิติรวม ไม่มีการเปิดเผยชื่อหรือเลขหนังสือเดินทางของแขก",
    ],
  },
};
