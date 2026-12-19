import Select from "../../components/MotionSelect";
import Popover from "@mui/material/Popover";
import useMediaQuery from "@mui/material/useMediaQuery";
import SurfaceTransition from "../../components/SurfaceTransition";
import { ModalPortalContext } from "../../components/ModalPortalContext";
import Search from "@boxicons/react/Search";
import Note from "@boxicons/react/Note";
import ChevronDown from "@boxicons/react/ChevronDown";
import Calendar from "@boxicons/react/Calendar";
import Filter from "@boxicons/react/Filter";
import X from "@boxicons/react/X";

import { components, type OptionProps } from "react-select";
import { useState, type KeyboardEvent } from "react";
import dayjs from "dayjs";
import ActionButton from "../../components/ActionButton";
import { AppModal, ModalBody, ModalHeader } from "../../components/modal/AppModal";
import { CalendarInput } from "../../components/CalendarInput";
import { PreferredDateInput } from "../../components/PreferredDateInput";
import { useAuth } from "../../context/AuthContext";
import { formatDisplayDate } from "../../helpers/displayDate";
import { platformOptions, roomIdOptions } from "../../helpers/options";
import { customStyles, type OptionType } from "../../helpers/selectStyling";
import { defaultMasterFilters, type MasterFilters, type MasterRange } from "./masterFilters";
import "../bookings/BookingCheckbox.css";
import "./MasterToolbar.css";

const bookingStatusOptions: OptionType[] = [
  { value: "booked", label: "ยังไม่ Check-In" },
  { value: "checkedIn", label: "Check-In แล้ว" },
  { value: "checkedOut", label: "Check-Out แล้ว" },
  { value: "cancelled", label: "ยกเลิกแล้ว" },
  { value: "noShow", label: "No-Show" },
];

const filterFields = [
  { key: "room", label: "ห้อง", placeholder: "ทุกห้อง", options: roomIdOptions },
  { key: "channel", label: "ช่องทางการจอง", placeholder: "ทุกช่องทาง", options: platformOptions },
  { key: "status", label: "สถานะ", placeholder: "ทุกสถานะ", options: bookingStatusOptions },
] as const;

const modes = { checkIn: "Check-In", checkOut: "Check-Out", stay: "คืนที่พัก" } as const;
const dateModes = ["", "checkIn", "checkOut", "stay"] as const;
const payments = { paid: "Paid", unpaid: "Unpaid" } as const;
const paymentOptions = [
  { value: "unpaid", label: payments.unpaid },
  { value: "paid", label: payments.paid },
] as const;
const scopes = [
  { value: "booking", label: "ชื่อแขก / Booking ID" },
  { value: "note", label: "โน้ตการจอง" },
] as const;

const closeMenuFirst = (event: KeyboardEvent<HTMLElement>) => {
  if (event.key === "Escape" && event.currentTarget.querySelector('[aria-expanded="true"]')) {
    event.stopPropagation();
  }
};

const dateKey = (date: dayjs.Dayjs) => date.format("YYYY-MM-DD");

const CheckOption = (props: OptionProps<OptionType, true>) => (
  <components.Option {...props}>
    <span className="checkbox">
      <input type="checkbox" checked={props.isSelected} tabIndex={-1} aria-hidden="true" readOnly />
      <span className="box" aria-hidden="true" />{props.label}
    </span>
  </components.Option>
);

type Props = {
  filters: MasterFilters;
  onChange: (filters: MasterFilters) => void;
  total?: number;
  onAdd: () => void;
};

const MasterToolbar = ({ filters, onChange, total, onAdd }: Props) => {
  const { user } = useAuth();
  const dateFormat = user?.settings.dateFormat;
  const mobile = useMediaQuery("(max-width:760px)");
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [menuHost, setMenuHost] = useState<HTMLDivElement | null>(null);
  const { range, jump, scope, payment, search } = filters;
  const note = scope === "note";
  const active = filterFields.filter(({ key }) => filters[key].length);
  const count = active.length + Number(!!payment) + Number(!!range);
  const update = (patch: Partial<MasterFilters>) => onChange({ ...filters, ...patch });
  const close = () => setAnchor(null);
  const clear = () => {
    onChange({ ...defaultMasterFilters, scope, search });
    close();
  };
  const applyRange = (mode: MasterRange["mode"], from: string, to = from) =>
    update({ jump: "", range: { mode, from, to } });
  const today = dayjs();
  const start = range?.from || jump || dateKey(today);
  const end = range?.to || start;
  const mode = range?.mode || "checkIn";
  const weekStart = today.subtract((today.day() + 6) % 7, "day");
  const shortSearch = search.trim().length > 0 && search.trim().length < 3;

  const content = (
    <div className="home__filterFields">
      <div className="masterDates">
        <div className="appModal__fieldLabel" id="master-date-label">ช่วงวันที่</div>
        <div className="cancellation__segmentedControl" role="group" aria-labelledby="master-date-label">
          {dateModes.map(key => {
            const selected = (range?.mode ?? "") === key;
            return (
              <button type="button" key={key} aria-pressed={selected}
                className={`cancellation__segment${selected ? " cancellation__segment--active" : ""}`}
                onClick={() => key ? applyRange(key, start, end) : update({ range: null })}>
                {key ? modes[key] : "ทั้งหมด"}
              </button>
            );
          })}
        </div>
        {range && <>
          <div className="home__checkInDates">
            <PreferredDateInput value={start} aria-label="ตั้งแต่วันที่" min="1900-01-01" max="9998-12-31"
              allowClear={false} onChange={from => applyRange(mode, from, start !== end && end > from ? end : from)} />
            <span>ถึง</span>
            <PreferredDateInput value={end} aria-label="ถึงวันที่" min={start} max="9998-12-31"
              allowClear={false} onChange={to => applyRange(mode, start, to)} />
          </div>
          <div className="masterPresets">
            <button type="button" onClick={() => applyRange(mode, dateKey(today))}>วันนี้</button>
            <button type="button" onClick={() => applyRange(mode, dateKey(weekStart), dateKey(weekStart.add(6, "day")))}>สัปดาห์นี้</button>
            <button type="button" onClick={() => applyRange(mode, dateKey(today.startOf("month")), dateKey(today.endOf("month")))}>เดือนนี้</button>
          </div>
        </>}
      </div>
      {filterFields.map(({ key, label, placeholder, options }) => (
        <div key={key}>
          <label className="appModal__fieldLabel" htmlFor={`master-${key}`}>{label}</label>
          <Select<OptionType, true> isMulti isClearable hideSelectedOptions={false} closeMenuOnSelect={false}
            tabSelectsValue={false}
            onKeyDown={closeMenuFirst}
            blurInputOnSelect={false} inputId={`master-${key}`} styles={customStyles<OptionType, true>()}
            components={{ Option: CheckOption }} classNamePrefix="rs" placeholder={placeholder}
            options={options} value={options.filter(option => filters[key].includes(option.value))}
            onChange={items => update({ [key]: items.map(item => item.value) })} />
        </div>
      ))}
      <div>
        <label className="appModal__fieldLabel" htmlFor="master-payment">ค่าห้อง</label>
        <Select inputId="master-payment" isClearable isSearchable={false} classNamePrefix="rs"
          styles={customStyles<(typeof paymentOptions)[number]>()} placeholder="ทั้งหมด"
          options={paymentOptions} value={paymentOptions.find(item => item.value === payment) ?? null}
          onKeyDown={closeMenuFirst} onChange={item => update({ payment: item?.value ?? "" })} />
      </div>
      <div className="home__filterFooter">
        <button type="button" className="home__clearFilters" onClick={clear} disabled={!count && !jump}>ล้างตัวกรอง</button>
        <ActionButton text="เสร็จสิ้น" icon="bx-check" highlight onClick={close} />
      </div>
    </div>
  );

  return (
    <section className="home__masterControls" aria-label="ค้นหาการจอง">
      <div className="home__masterToolbar">
        <div className="home__masterSearch">
          <Select className={note ? "masterScope masterScope--note" : "masterScope"} classNamePrefix="scope" aria-label="ค้นหาใน"
            isSearchable={false} options={scopes} value={note ? scopes[1] : scopes[0]}
            styles={customStyles<(typeof scopes)[number]>()}
            components={{ DropdownIndicator: () => <ChevronDown aria-hidden="true" /> }}
            formatOptionLabel={(item, { context }) => context === "menu" ? item.label :
              item.value === "note" ? <><Note aria-hidden="true" />โน้ต</> : <Search aria-hidden="true" />}
            onChange={item => item && update({ scope: item.value })} />
          <input type="search" value={search} autoComplete="off"
            placeholder={note ? "ค้นหาโน้ตการจอง" : "ชื่อแขก หรือ Booking ID"}
            aria-label={note ? "ค้นหาโน้ตการจอง" : "ค้นหาด้วยชื่อแขกหรือ Booking ID"}
            onChange={event => update({ search: event.target.value })} />
        </div>
        <CalendarInput showToday value={jump} className="home__action home__filterButton"
          min="1900-01-01" max="9998-12-31" align="center" aria-label="ไปยังวันที่"
          displayFormat={dateFormat === "d MMM yyyy" ? "D MMM YY" : "DD/MM/YY"}
          placeholder="ไปยังวันที่" data-active={!!jump}
          onChange={date => update({ jump: date, range: null })} />
        <button type="button" className="home__action home__filterButton"
          aria-label={count ? `ตัวกรอง (${count})` : "ตัวกรอง"} aria-haspopup="dialog" aria-expanded={!!anchor}
          data-active={!!count} onClick={event => setAnchor(event.currentTarget)}>
          <Filter aria-hidden="true" /><span>ตัวกรอง</span>
          {!!count && <small>{count}</small>}
        </button>
        <ActionButton text="เพิ่มการจองใหม่" tooltip="เพิ่มการจองใหม่" icon="bx-plus" highlight
          className="home__addBookingAction" onClick={onAdd} />
      </div>
      {(jump || count > 0 || total !== undefined || shortSearch) && (
        <div className="home__filterChips">
          {jump && <button type="button" onClick={() => update({ jump: "" })}>
            เริ่ม {formatDisplayDate(jump, dateFormat)}<X aria-hidden="true" />
          </button>}
          {range && <button type="button" onClick={() => update({ range: null })}>
            <Calendar aria-hidden="true" />{modes[mode]} {formatDisplayDate(start, dateFormat)}
            {end !== start && " – " + formatDisplayDate(end, dateFormat)}<X aria-hidden="true" />
          </button>}
          {active.map(({ key, options, label }) => {
            const values = filters[key];
            if (values.length > 3) return <button type="button" key={key} onClick={() => update({ [key]: [] })}>
              {values.length} {label}<X aria-hidden="true" />
            </button>;
            return options.filter(o => values.includes(o.value)).map(o => (
              <button type="button" key={key + o.value} aria-label={`ล้าง${label} ${o.label}`}
                onClick={() => update({ [key]: values.filter(v => v !== o.value) })}>
                {o.label}<X aria-hidden="true" />
              </button>
            ));
          })}
          {payment && <button type="button" onClick={() => update({ payment: "" })}>
            {payments[payment]}<X aria-hidden="true" />
          </button>}
          {count > 0 && <button type="button" className="home__clearFilters" onClick={clear}>ล้างตัวกรอง</button>}
          <span role="status" className="masterTotal">
            {shortSearch ? "พิมพ์อย่างน้อย 3 ตัวอักษร" : total !== undefined ? `พบ ${total.toLocaleString("th-TH")} รายการ` : ""}
          </span>
        </div>
      )}
      {mobile ? (
        <AppModal open={!!anchor} size="compact" spacing="tight" onClose={close}>
          <ModalHeader title="ตัวกรอง" />
          <ModalBody>{content}</ModalBody>
        </AppModal>
      ) : (
        <Popover open={!!anchor} anchorEl={anchor} onClose={close}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
          transformOrigin={{ vertical: -10, horizontal: "right" }}
          slots={{ transition: SurfaceTransition }}
          slotProps={{ paper: { className: "home__filterPopover", role: "dialog", "aria-label": "ตัวกรอง" } }}>
          <div ref={setMenuHost}>
            <ModalPortalContext.Provider value={menuHost}>
              <h3>ตัวกรอง</h3>
              {content}
            </ModalPortalContext.Provider>
          </div>
        </Popover>
      )}
    </section>
  );
};

export default MasterToolbar;
