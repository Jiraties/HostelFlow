import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router";
import { useAuth } from "../context/AuthContext";
import { API_URL } from "../config/api";
import { fetchCachedQuery, peekCachedQuery } from "../helpers/queryCache";
import type { CashPositionData } from "../types/cashShiftTypes";
import "./CashShiftNudge.css";

const CASH_POSITION_CACHE_KEY = "cash-position:current";
const CASH_POSITION_TTL_MS = 15_000;

const CashShiftNudge = () => {
  const { user, resolveStaffName } = useAuth();
  const navigate = useNavigate();
  const [cashPosition, setCashPosition] = useState<CashPositionData | null>(
    () =>
      peekCachedQuery<CashPositionData>(
        CASH_POSITION_CACHE_KEY,
        CASH_POSITION_TTL_MS,
      )?.data ?? null,
  );

  useEffect(() => {
    let active = true;

    fetchCachedQuery<CashPositionData>(
      CASH_POSITION_CACHE_KEY,
      async () => {
        const response = await axios.get<CashPositionData>(
          `${API_URL}/finance/cash-position`,
          {
            withCredentials: true,
          },
        );
        return response.data;
      },
      { ttlMs: CASH_POSITION_TTL_MS },
    )
      .then((data) => {
        if (active) setCashPosition(data);
      })
      .catch((error) => {
        if (axios.isCancel(error) || error.name === "CanceledError") return;
        if (active) setCashPosition(null);
      });

    return () => {
      active = false;
    };
  }, []);

  if (!cashPosition) return null;

  const activeShift = cashPosition.activeShift;
  if (activeShift?.staffUsername === user?.username) return null;

  const staffName =
    activeShift?.staff?.name || resolveStaffName(activeShift?.staffUsername);
  const message = activeShift
    ? `กะเงินสดของ ${staffName} เปิดอยู่ หากรับเงินแทนกัน ควรจัดการรับส่งเงินก่อน`
    : "ยังไม่ได้เปิดกะเงินสดวันนี้ รายการนี้จะไม่ถูกผูกกับกะเงินสด";

  return (
    <aside className="cashShiftNudge" role="status">
      <i className="bx bx-message-bubble-exclamation" aria-hidden="true" />
      <p>{message}</p>
      <button type="button" onClick={() => navigate("/#cash-close")}>
        จัดการกะเงินสด
      </button>
    </aside>
  );
};

export default CashShiftNudge;
