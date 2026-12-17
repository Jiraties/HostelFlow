import { ModalSurface, ModalHeading, ModalFooter, ModalRoot,  } from "./modal/AppModal";
import { useEffect, useId, useState } from "react";
import toast from "react-hot-toast";
import ActionButton from "./ActionButton";
import UnsavedChangesModal from "./UnsavedChangesModal";
import { profilePictureUrl } from "../helpers/profilePictureUrl";
import { requestUnsavedModalClose } from "../helpers/modalGuards";
import RecentActivities from "../features/activities/RecentActivities";
import "../features/bookings/AddBooking.css";
import "../features/bookings/Cancellation.css";
import "../features/bookings/ViewBooking.css";
import "./ManageUser.css";

export type ManagedStaffUser = {
  userId: string;
  username: string;
  name: string;
  admin: boolean;
  active: boolean;
  profilePictureUrl: string;
};

type UserUpdate = Partial<Pick<ManagedStaffUser, "name" | "admin" | "active">>;

type ManageUserProps = {
  user: ManagedStaffUser;
  currentUserId?: string;
  verified: boolean;
  onClose: () => void;
  onSave: (updates: UserUpdate) => Promise<void>;
  onResetPassword: (password: string) => Promise<void>;
  saving: boolean;
  resettingPassword: boolean;
};

const EditUserModal = ({
  user,
  isSelf,
  onClose,
  onSave,
  saving,
  onDirtyChange,
}: {
  user: ManagedStaffUser;
  isSelf: boolean;
  onClose: () => void;
  onSave: (updates: UserUpdate) => Promise<void>;
  saving: boolean;
  onDirtyChange?: (isDirty: boolean) => void;
}) => {
  const [name, setName] = useState(user.name);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const fieldId = useId();
  const [admin, setAdmin] = useState(user.admin);
  const [active, setActive] = useState(user.active);

  useEffect(() => {
    onDirtyChange?.(
      name !== user.name || admin !== user.admin || active !== user.active,
    );

    return () => onDirtyChange?.(false);
  }, [active, admin, name, onDirtyChange, user.active, user.admin, user.name]);

  const saveHandler = async () => {
    setValidationAttempted(true);
    if (!name.trim()) throw new Error("กรุณากรอกชื่อพนักงาน");

    await onSave({
      ...(name.trim() !== user.name && { name: name.trim() }),
      ...(admin !== user.admin && { admin }),
      ...(active !== user.active && { active }),
    });
    onClose();
  };

  return (
    <ModalSurface as="form" onClose={onClose} className="manageUserModal">
      <div className="manageUserModal__header">
        <ModalHeading>แก้ไขผู้ใช้</ModalHeading>
        {isSelf && (
          <div className="manageUser__guardNote">
            <i className="bx bx-message-bubble-exclamation" />
            <p>
              คุณไม่สามารถปิดใช้งานบัญชีตัวเองหรือถอดสิทธิ์ Admin ของตัวเองได้
            </p>
          </div>
        )}
      </div>

      <div className="manageUserModal__form">
        <div>
          <p className="appModal__fieldLabel">ชื่อ-นามสกุล</p>
          <input
            type="text"
            className="boxInput"
            aria-invalid={validationAttempted && !name.trim()}
            aria-label="ชื่อ-นามสกุล"
            aria-describedby={validationAttempted && !name.trim() ? `${fieldId}-name-error` : undefined}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {validationAttempted && !name.trim() && <p id={`${fieldId}-name-error`} className="formField__error">กรุณากรอกชื่อพนักงาน</p>}
        </div>

        <div>
          <p className="appModal__fieldLabel">สิทธิ์ผู้ใช้</p>
          <div className="cancellation__segmentedControl manageUser__toggle" role="group" aria-label="สิทธิ์ผู้ใช้">
            <button
              type="button"
              disabled={isSelf}
              className={
                "cancellation__segment" +
                (!admin ? " cancellation__segment--active" : "")
              }
              aria-pressed={!admin}
              onClick={() => setAdmin(false)}
            >
              <i className="bx bx-user" />
              Staff
            </button>
            <button
              type="button"
              className={
                "cancellation__segment" +
                (admin ? " cancellation__segment--active" : "")
              }
              aria-pressed={admin}
              onClick={() => setAdmin(true)}
            >
              <i className="bx bx-shield-quarter" />
              Admin
            </button>
          </div>
        </div>

        <div>
          <p className="appModal__fieldLabel">สถานะบัญชี</p>
          <div className="cancellation__segmentedControl manageUser__toggle" role="group" aria-label="สถานะบัญชี">
            <button
              type="button"
              disabled={isSelf}
              className={
                "cancellation__segment" +
                (active ? " cancellation__segment--active" : "")
              }
              aria-pressed={active}
              onClick={() => setActive(true)}
            >
              <i className="bx bx-check-circle" />
              Active
            </button>
            <button
              type="button"
              disabled={isSelf}
              className={
                "cancellation__segment" +
                (!active ? " cancellation__segment--active" : "")
              }
              aria-pressed={!active}
              onClick={() => setActive(false)}
            >
              <i className="bx bx-block" />
              Inactive
            </button>
          </div>
        </div>
      </div>

      <ModalFooter className="manageUserModal__actions">
        <ActionButton
          text="บันทึก"
          icon="bx-save"
          highlight
          disabled={saving}
          onClick={() =>
            toast.promise(saveHandler(), {
              loading: "กำลังบันทึกข้อมูลผู้ใช้",
              success: "บันทึกข้อมูลผู้ใช้เรียบร้อยแล้ว",
              error: (err) =>
                err.response?.data?.message ||
                err.message ||
                "ไม่สามารถบันทึกข้อมูลผู้ใช้ได้",
            })
          }
        />
      </ModalFooter>
    </ModalSurface>
  );
};

const ResetPasswordModal = ({
  onClose,
  onResetPassword,
  resettingPassword,
  onDirtyChange,
}: {
  onClose: () => void;
  onResetPassword: (password: string) => Promise<void>;
  resettingPassword: boolean;
  onDirtyChange?: (isDirty: boolean) => void;
}) => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [validationAttempted, setValidationAttempted] = useState(false);
  const fieldId = useId();

  useEffect(() => {
    onDirtyChange?.(Boolean(password || confirmPassword));

    return () => onDirtyChange?.(false);
  }, [confirmPassword, onDirtyChange, password]);

  const resetPasswordHandler = async () => {
    setValidationAttempted(true);
    if (!password) throw new Error("กรุณากรอกรหัสผ่านใหม่");
    if (password.length < 12)
      throw new Error("รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร");
    if (password !== confirmPassword) throw new Error("รหัสผ่านไม่ตรงกัน");

    await onResetPassword(password);
    onClose();
  };

  return (
    <ModalSurface as="form" onClose={onClose} className="manageUserModal">
      <ModalHeading>รีเซ็ตรหัสผ่าน</ModalHeading>
      <div className="manageUserModal__form">
        {/* <div className="manageUserModal__target">
          <p>{user.name}</p>
          <span>@{user.username}</span>
        </div> */}
        <div>
          <p className="appModal__fieldLabel">รหัสผ่านใหม่</p>
          <input
            type="password"
            minLength={12}
            autoComplete="new-password"
            className="boxInput"
            aria-invalid={validationAttempted && password.length < 12}
            aria-label="รหัสผ่านใหม่"
            aria-describedby={validationAttempted && password.length < 12 ? `${fieldId}-password-error` : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {validationAttempted && password.length < 12 && <p id={`${fieldId}-password-error`} className="formField__error">รหัสผ่านต้องมีอย่างน้อย 12 ตัวอักษร</p>}
        </div>
        <div>
          <p className="appModal__fieldLabel">ยืนยันรหัสผ่าน</p>
          <input
            type="password"
            minLength={12}
            autoComplete="new-password"
            className="boxInput"
            aria-invalid={validationAttempted && password !== confirmPassword}
            aria-label="ยืนยันรหัสผ่าน"
            aria-describedby={validationAttempted && password !== confirmPassword ? `${fieldId}-confirm-error` : undefined}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          {validationAttempted && password !== confirmPassword && <p id={`${fieldId}-confirm-error`} className="formField__error">รหัสผ่านไม่ตรงกัน</p>}
        </div>
      </div>

      <ModalFooter className="manageUserModal__actions">
        <ActionButton
          text="รีเซ็ตรหัสผ่าน"
          icon="bx-key"
          highlight
          disabled={resettingPassword}
          onClick={() =>
            toast.promise(resetPasswordHandler(), {
              loading: "กำลังรีเซ็ตรหัสผ่าน",
              success: "รีเซ็ตรหัสผ่านเรียบร้อยแล้ว",
              error: (err) =>
                err.response?.data?.message ||
                err.message ||
                "ไม่สามารถรีเซ็ตรหัสผ่านได้",
            })
          }
        />
      </ModalFooter>
    </ModalSurface>
  );
};

const ManageUser = ({
  user,
  currentUserId,
  verified,
  onClose,
  onSave,
  onResetPassword,
  saving,
  resettingPassword,
}: ManageUserProps) => {
  const [editModalIsOpen, setEditModalIsOpen] = useState(false);
  const [passwordModalIsOpen, setPasswordModalIsOpen] = useState(false);
  const [editModalIsDirty, setEditModalIsDirty] = useState(false);
  const [passwordModalIsDirty, setPasswordModalIsDirty] = useState(false);
  const [pendingUnsavedClose, setPendingUnsavedClose] = useState<
    (() => void) | null
  >(null);
  const isSelf = currentUserId === user.userId;

  return (
    <>
      <ModalSurface layout="block" onClose={onClose}>
        <header className="manageUser__hero">
          <img
            className="manageUser__avatar"
            src={profilePictureUrl(user.profilePictureUrl)}
            alt=""
          />
          <div className="manageUser__identity">
            <div className="manageUser__nameRow">
              <ModalHeading className="manageUser__name">{user.name}</ModalHeading>
              {user.admin && (
                <span className="manageUser__chip manageUser__chip--admin">
                  Admin
                </span>
              )}
              {isSelf && <span className="manageUser__selfTag">คุณ</span>}
            </div>
            <div className="manageUser__usernameRow">
              <p className="manageUser__username">@{user.username}</p>
              {!user.active && (
                <span className="manageUser__chip manageUser__chip--inactive">
                  Inactive
                </span>
              )}
            </div>
          </div>
        </header>

        <div className="manageUser__workspace">
          <aside className="manageUser__accountColumn">
            <section className="manageUser__accountSection">
              <div className="manageUser__sectionTitle">
                <i className="bx bx-user-square" aria-hidden="true" />
                <h2>ข้อมูลบัญชี</h2>
              </div>
              <dl className="manageUser__facts">
                <div>
                  <dt>Username</dt>
                  <dd className="manageUser__factUsername">@{user.username}</dd>
                </div>
                <div>
                  <dt>สิทธิ์ผู้ใช้</dt>
                  <dd>
                    {user.admin ? (
                      <span className="manageUser__chip manageUser__chip--admin">
                        Admin
                      </span>
                    ) : (
                      "Staff"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>สถานะบัญชี</dt>
                  <dd>
                    <span
                      className={`manageUser__chip ${
                        user.active
                          ? "manageUser__chip--active"
                          : "manageUser__chip--inactive"
                      }`}
                    >
                      {user.active ? "Active" : "Inactive"}
                    </span>
                  </dd>
                </div>
              </dl>
            </section>

            <section className="manageUser__accountSection manageUser__controlsSection">
              <div className="manageUser__actionPanel">
                <button type="button" disabled={!verified} onClick={() => setEditModalIsOpen(true)}>
                  <div className="manageUser__actionMain">
                    <i className="bx bx-cog" aria-hidden="true" />
                    <strong>แก้ไขข้อมูลผู้ใช้</strong>
                  </div>
                  <i className="bx bx-chevron-right" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={!verified}
                  onClick={() => setPasswordModalIsOpen(true)}
                >
                  <div className="manageUser__actionMain">
                    <i className="bx bx-key" aria-hidden="true" />
                    <strong>รีเซ็ตรหัสผ่าน</strong>
                  </div>
                  <i className="bx bx-chevron-right" aria-hidden="true" />
                </button>
              </div>
            </section>
          </aside>

          <section className="manageUser__history">
            <RecentActivities userId={user.userId} />
          </section>
        </div>
      </ModalSurface>

      <ModalRoot
        open={editModalIsOpen}
        onClose={() =>
          requestUnsavedModalClose(
            editModalIsDirty,
            () => setEditModalIsOpen(false),
            () => setPendingUnsavedClose(() => () => setEditModalIsOpen(false)),
          )
        }
      >
        <>
          {editModalIsOpen ? (
            <EditUserModal
              user={user}
              isSelf={isSelf}
              onClose={() => setEditModalIsOpen(false)}
              onSave={onSave}
              saving={saving}
              onDirtyChange={setEditModalIsDirty}
            />
          ) : null}
        </>
      </ModalRoot>

      <ModalRoot
        open={passwordModalIsOpen}
        onClose={() =>
          requestUnsavedModalClose(
            passwordModalIsDirty,
            () => setPasswordModalIsOpen(false),
            () =>
              setPendingUnsavedClose(() => () => setPasswordModalIsOpen(false)),
          )
        }
      >
        <>
          {passwordModalIsOpen ? (
            <ResetPasswordModal
              onClose={() => setPasswordModalIsOpen(false)}
              onResetPassword={onResetPassword}
              resettingPassword={resettingPassword}
              onDirtyChange={setPasswordModalIsDirty}
            />
          ) : null}
        </>
      </ModalRoot>
      <ModalRoot
        open={!!pendingUnsavedClose}
        onClose={() => setPendingUnsavedClose(null)}
      >
        <UnsavedChangesModal
          onClose={() => setPendingUnsavedClose(null)}
          onDiscard={() => {
            pendingUnsavedClose?.();
            setPendingUnsavedClose(null);
          }}
        />
      </ModalRoot>
    </>
  );
};

export default ManageUser;
