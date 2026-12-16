import { useEffect, useState } from "react";
import axios from "axios";
import { API_URL } from "../config/api";
import { getApiErrorMessage } from "../helpers/apiErrorMessage";
import type { RoomMove } from "../helpers/calendarRoomMove";
import type { SwapChoices } from "../helpers/calendarSwap";

type Request = { move: RoomMove; effective?: string };
type Result = Request & { data?: SwapChoices; error?: string };

export function useRoomSwap(move: RoomMove | null, dropped: boolean) {
  const [date, setDate] = useState<Request>();
  const [result, setResult] = useState<Result>();
  const [selected, setSelected] = useState<{ result: Result; token: string }>();
  const effective = date?.move === move ? date?.effective : undefined;
  const current = result?.move === move && result?.effective === effective ? result : undefined;

  useEffect(() => {
    if (!move?.swap || current) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      axios.post<SwapChoices>(API_URL + "/bookings/room-swaps/preview", { ...move, effective }, {
        signal: controller.signal, withCredentials: true,
      }).then(({ data }) => {
        if (!controller.signal.aborted) setResult({ move, effective, data });
      }).catch((error) => {
        if (!controller.signal.aborted) setResult({
          move, effective, error: getApiErrorMessage(error, "ตรวจสอบการสลับเตียงไม่สำเร็จ"),
        });
      });
    }, dropped ? 0 : 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [move, effective, dropped, current]);

  const data = current?.data;
  // A fresh drag always starts with the first (least disruptive) choice.
  const token = selected?.result === current ? selected?.token : undefined;
  const option = data?.options.find(o => o.token === token) ?? data?.options[0];
  return {
    data, option, effective, error: current?.error,
    select: (token: string) => { if (current) setSelected({ result: current, token }); },
    changeDate(value: string) {
      if (!move || !data || value < data.earliest || value >= data.end) return;
      setSelected(undefined);
      setDate({ move, effective: value === data.earliest ? undefined : value });
    },
  };
}
