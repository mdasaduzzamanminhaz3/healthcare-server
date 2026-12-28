import { AppDataSource } from "../../config/data-source.js";
import { Notification } from "../../entities/Notification.js";
import { AppError } from "../../utils/AppError.js";

export async function getMyNotifications(userId: string) {
  const notifications = await AppDataSource.getRepository(Notification).find({
    where: { userId },
    order: { createdAt: "DESC" },
    take: 50,
  });
  return {
    unreadCount: notifications.filter((n) => !n.isRead).length,
    notifications,
  };
}

export async function markNotificationRead(
  userId: string,
  notificationId: string
) {
  const repo = AppDataSource.getRepository(Notification);
  const notification = await repo.findOne({ where: { id: notificationId } });
  if (!notification) {
    throw new AppError(404, "Notification not found");
  }
  if (notification.userId !== userId) {
    throw new AppError(403, "You can only read your own notifications");
  }
  notification.isRead = true;
  return repo.save(notification);
}