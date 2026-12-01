import Modal from "../components/MotionModal";
import ModalCloseButton from "../components/ModalCloseButton";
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

  return (
    <div className="analyticsFormula__card">
      <div className="analyticsFormula__equation analyticsFormula__equation--sum">
        <span className="analyticsFormula__lhs">{formula.result}</span>
        <span className="analyticsFormula__op" aria-hidden="true">
          =
        </span>
        <span className="analyticsFormula__terms">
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
        </span>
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
        className="analyticsFormulaModal"
        onClick={(e) => e.stopPropagation()}
      >
        <ModalCloseButton onClick={onClose} />

        <header className="analyticsFormulaModal__header">
          <span className="analyticsFormulaModal__eyebrow">วิธีคำนวณ</span>
          <h2 id="analytics-formula-title">{guide.title}</h2>
          {guide.subtitle && (
            <p className="analyticsFormulaModal__subtitle">{guide.subtitle}</p>
          )}
        </header>

        <p className="analyticsFormulaModal__summary">{guide.summary}</p>

        {guide.formulas && guide.formulas.length > 0 && (
          <div className="analyticsFormulaModal__formulas" aria-label="สูตรการคำนวณ">
            {guide.formulas.map((formula, index) => (
              <FormulaDisplay key={`${guide.id}-formula-${index}`} formula={formula} />
            ))}
          </div>
        )}

        {(guide.included?.length || guide.excluded?.length) && (
          <div className="analyticsFormulaModal__rulesGrid">
            {guide.included && guide.included.length > 0 && (
              <section className="analyticsFormulaModal__ruleBox">
                <h3>
                  <i className="bx bx-check-circle analyticsFormulaModal__icon--in" aria-hidden="true" />
                  รวมอยู่ในยอดนี้
                </h3>
                <ul>
                  {guide.included.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            )}

            {guide.excluded && guide.excluded.length > 0 && (
              <section className="analyticsFormulaModal__ruleBox">
                <h3>
                  <i className="bx bx-x-circle analyticsFormulaModal__icon--out" aria-hidden="true" />
                  ไม่รวมในยอดนี้
                </h3>
                <ul>
                  {guide.excluded.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {guide.notes && guide.notes.length > 0 && (
          <section className="analyticsFormulaModal__notes">
            <h3>หมายเหตุเพิ่มเติม</h3>
            <ul>
              {guide.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
};

export default AnalyticsFormulaModal;
