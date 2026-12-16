import { useState } from "react";
import { CarFront, Footprints, LocateFixed, MapPin, Pencil } from "lucide-react";
import { formatMadisonTime } from "./language";
import Modal, { type ModalProps } from "./Modal";
import type { ParkedCar } from "./personal";
import { returnDirections, type ParkingRow } from "./parking";
import { madisonInput, MINUTE, parseMadisonInput, shortName } from "./planner";
import { ui } from "./ui";
import { estimateStay, formatCost } from "./visitor-rates";

type Props = ModalProps & {
  rows: ParkingRow[];
  now: number;
  car: ParkedCar | null;
  initialId: string | null;
  onPark: (value: ParkedCar | null) => void;
  onShow: (id: string) => void;
  onReturn: (id: string) => void;
};

export default function CarDialog({ language, rows, now, car, initialId, onPark, onClose, onShow, onReturn }: Props) {
  const u = ui[language];
  const parked = rows.find(row => row.garage.id === car?.id);
  const replacing = !!car && !!initialId && car.id !== initialId;
  const [edit, setEdit] = useState(!car || !parked || replacing);
  const [clear, setClear] = useState(false);
  const [id, setId] = useState(initialId ?? parked?.garage.id ?? "");
  const [note, setNote] = useState(replacing ? "" : car?.note ?? "");
  const [entry, setEntry] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const initialTime = car?.id === id ? car.at : now;
  const location = rows.find(row => row.garage.id === id);
  const elapsed = car ? Math.max(0, Math.floor((now - car.at) / MINUTE)) : 0;
  const billedMinutes = car ? Math.max(1, Math.ceil((now - car.at) / MINUTE)) : 0;
  const cents = parked && car ? estimateStay(parked.garage, parked.source, car.at, billedMinutes).cents : null;

  return <Modal language={language} title={u.myCar} onClose={onClose}>
    {clear ? <>
      <h3>{u.confirmEnd}</h3>
      <p className="help-text">{u.endNote}</p>
      <div className="modal-actions">
        <button type="button" className="button outline" onClick={() => setClear(false)}>{u.cancel}</button>
        <button type="button" className="button primary" onClick={() => onPark(null)}>{u.end}</button>
      </div>
    </> : edit || !car || !parked ? <form className="car-form" onSubmit={event => {
      event.preventDefault();
      if (!location) return;
      const time = Date.now();
      const at = entry === null ? (car?.id === id ? car.at : time) : parseMadisonInput(entry, time, "parked");
      if (at === null) { setError(true); return; }
      onPark({ id, note: note.trim(), at });
    }}>
      {!car && <p className="help-text">{u.carIntro}</p>}
      {car && car.id !== id && <p className="notice">{u.changeCar} · {parked ? shortName(parked.garage) : car.id} → {location && shortName(location.garage)}</p>}
      <label>{u.chooseLot}
        <select value={id} required onChange={event => { setId(event.target.value); setError(false); }}>
          <option value="" disabled>{u.selectLot}</option>
          {[...rows].sort((a, b) => Number(a.garage.lot ?? Infinity) - Number(b.garage.lot ?? Infinity)).map(({ garage }) =>
            <option key={garage.id} value={garage.id}>{garage.lot ? garage.lot + " · " : ""}{shortName(garage)}</option>)}
        </select>
      </label>
      <label>{u.parkedTime} <span>({u.madisonTime})</span>
        <input type="datetime-local" required value={entry ?? madisonInput(initialTime)}
          min={madisonInput(Math.min(initialTime, now - 7 * 1440 * MINUTE))}
          onChange={event => { setEntry(event.target.value); setError(false); }} />
      </label>
      {error && <p role="alert" className="help-text warning">{u.invalidEntry}</p>}
      <label>{u.note} <span>({u.noteOptional})</span>
        <input type="text" value={note} maxLength={160} placeholder={u.noteHint} onChange={event => setNote(event.target.value)} />
      </label>
      <p className="help-text">{u.carPrivacy}</p>
      <div className="modal-actions">
        <button type="button" className="button outline" onClick={onClose}>{u.cancel}</button>
        <button type="submit" className="button primary" disabled={!location}>
          <CarFront size={17} />{car && car.id === id ? u.save : u.saveSpot}
        </button>
      </div>
      {car && !parked && <button className="text-action" type="button" onClick={() => setClear(true)}>{u.endParking}</button>}
    </form> : <>
      <div className="car-heading">
        <div><h3>{parked.garage.name}</h3><p>{parked.garage.address}</p></div>
        <button type="button" className="icon-button" title={u.edit} aria-label={u.edit} onClick={() => setEdit(true)}><Pencil size={17} /></button>
      </div>
      {car.note && <p className="car-note">{car.note}</p>}
      <p className="help-text">{u.parkedSince} · {formatMadisonTime(new Date(car.at).toISOString(), language)}</p>
      <div className="car-stats">
        <div><small>{u.parkedFor}</small><strong>{u.elapsed(Math.floor(elapsed / 60), elapsed % 60)}</strong></div>
        <div><small>{u.currentCost}</small><strong>{formatCost(cents, language)}</strong></div>
      </div>
      <p className="help-text">{u.feeNote}</p>
      <button type="button" className="button primary find-car" onClick={() => onReturn(car.id)}>
        <LocateFixed size={17} />{u.findCar}
      </button>
      <p className="help-text">{u.carLocationHint}</p>
      <div className="modal-actions car-actions">
        <button type="button" className="button outline" onClick={() => onShow(car.id)}><MapPin size={16} />{u.showSpot}</button>
        <a className="button outline" href={returnDirections(parked.garage)} target="_blank" rel="noreferrer">
          <Footprints size={17} />{u.returnCar}
        </a>
      </div>
      <button className="text-action end-parking" type="button" onClick={() => setClear(true)}>{u.endParking}</button>
    </>}
  </Modal>;
}
