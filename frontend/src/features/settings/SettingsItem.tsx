import ActionButton from "../../components/ActionButton";

const SettingsItem = ({
  label,
  buttonLabel,
  action,
  icon,
  buttonClassName,
  loading = false,
}: {
  label: string;
  buttonLabel: string;
  action: () => void | Promise<unknown>;
  icon: string;
  buttonClassName: string;
  loading?: boolean;
}) => {
  return (
    <div className="settings__item">
      <p>{label}</p>
      <ActionButton
        text={buttonLabel}
        icon={icon}
        onClick={action}
        loading={loading}
        className={buttonClassName}
      />
    </div>
  );
};

export default SettingsItem;
