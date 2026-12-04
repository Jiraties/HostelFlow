import "./ModalCloseButton.css";

const ModalCloseButton = ({ onClick }: { onClick: () => void }) => {
  return (
    <button
      type="button"
      className="modalCloseButton"
      aria-label="ปิด"
      onClick={onClick}
    >
      <i className="bx bx-x" aria-hidden="true" />
    </button>
  );
};

export default ModalCloseButton;
