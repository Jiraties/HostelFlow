import { ModalHeader, ModalSurface } from "../../components/modal/AppModal";
import RecentActivities from "./RecentActivities";

const ViewActivities = ({
  userId,
  name,
  onClose,
}: {
  userId: string;
  name: string;
  onClose: () => void;
}) => {
  return (
    <ModalSurface onClose={onClose}>
      <ModalHeader title={`ประวัติของ ${name}`} />
      <RecentActivities userId={userId} />
    </ModalSurface>
  );
};

export default ViewActivities;
