import Modal from "../components/MotionModal";
import ModalCloseButton from "../components/ModalCloseButton";
import "../features/bookings/AddBooking.css";
import "./AnalyticsFormulaModal.css";
import type { AnalyticsMetricGuide, FormulaBlock } from "./analyticsMetricGuides";

const FormulaDisplay = ({ formula }: { formula: FormulaBlock }) => {
  if (formula.kind === "fraction") {
    return (
      <div className="analyticsFormula__card">
        <div className="analyticsFormula__equation">
          <span className="analyticsFormula__lhs">{formula.result}</span>
          <span className="analyticsFormula__op" aria-hidden="true">
            =
          </span>
          <span className="analyticsFormula__fraction">
            <span className="analyticsFormula__numerator">{formula.numerator}</span>
            <span className="analyticsFormula__bar" aria-hidden="true" />
            <span className="analyticsFormula__denominator">{formula.denominator}</span>
          </span>
          {formula.multiplier && (
            <span className="analyticsFormula__multiplier">{formula.multiplier}</span>
          )}
        </div>
      </div>
    );
  }

  // Multi-term sums (3+ terms) render as a clean LaTeX-style aligned stack; 1–2 terms stay on one centered line
  if (formula.terms.length >= 3) {
    return (
      <div className="analyticsFormula__card">
        <div className="analyticsFormula__aligned">
          {formula.terms.map((term, idx) => (
            <div className="analyticsFormula__alignedRow" key={`${term.label}-${idx}`}>
              <span className="analyticsFormula__alignedLhs">
                {idx === 0 ? formula.result : ""}
              </span>
              <span className="analyticsFormula__alignedOp" aria-hidden="true">
                {idx === 0 ? "=" : term.sign ?? "+"}
              </span>
              <span className="analyticsFormula__alignedTerm">{term.label}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="analyticsFormula__card">
      <div className="analyticsFormula__equation">
        <span className="analyticsFormula__lhs">{formula.result}</span>
        <span className="analyticsFormula__op" aria-hidden="true">
          =
        </span>
        {formula.terms.map((term, idx) => (
          <span className="analyticsFormula__term" key={`${term.label}-${idx}`}>
            {term.sign && (
              <span className="analyticsFormula__op" aria-hidden="true">
                {term.sign}
              </span>
            )}
            <span className="analyticsFormula__termLabel">{term.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

const AnalyticsFormulaModal = ({
  open,
  guide,
  onClose,
}: {
  open: boolean;
  guide: AnalyticsMetricGuide | null;
  onClose: () => void;
}) => {
  if (!guide) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      className="home__modalCenter"
      aria-labelledby="analytics-formula-title"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="addBooking__wrapper analyticsFormulaModal"
        onClick={(e) => e.stopPropagation()}
      >
        <ModalCloseButton onClick={onClose} />

        <header className="analyticsFormulaModal__header">
          <h1 id="analytics-formula-title" className="addBooking__title">
            {guide.title}
          </h1>
        </header>

        <p className="analyticsFormulaModal__summary">
          {guide.purpose && (
            <>
              <strong className="analyticsFormulaModal__purpose">
                {guide.purpose}
              </strong>{" "}
            </>
          )}
          <span>{guide.summary}</span>
        </p>

        {guide.formulas && guide.formulas.length > 0 && (
          <div className="analyticsFormulaModal__formulas" aria-label="สูตรการคำนวณ">
            {guide.formulas.map((formula, index) => (
              <FormulaDisplay key={`${guide.id}-formula-${index}`} formula={formula} />
            ))}
          </div>
        )}

        {(guide.included?.length || guide.excluded?.length || guide.notes?.length) && (
          <div className="analyticsFormulaModal__details">
            {guide.included && guide.included.length > 0 && (
              <section className="analyticsFormulaModal__detailBlock">
                <h3>รวมอยู่ในยอดนี้</h3>
                <ul className="analyticsFormulaModal__list">
                  {guide.included.map((item) => (
                    <li key={item}>
                      <i className="bx bx-check analyticsFormulaModal__icon--in" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {guide.excluded && guide.excluded.length > 0 && (
              <section className="analyticsFormulaModal__detailBlock">
                <h3>ไม่รวมในยอดนี้</h3>
                <ul className="analyticsFormulaModal__list">
                  {guide.excluded.map((item) => (
                    <li key={item}>
                      <i className="bx bx-x analyticsFormulaModal__icon--out" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {guide.notes && guide.notes.length > 0 && (
              <section className="analyticsFormulaModal__detailBlock">
                <h3>หมายเหตุ</h3>
                <ul className="analyticsFormulaModal__list analyticsFormulaModal__list--notes">
                  {guide.notes.map((note) => (
                    <li key={note}>
                      <i className="bx bx-info-circle analyticsFormulaModal__icon--note" aria-hidden="true" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default AnalyticsFormulaModal;
