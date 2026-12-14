import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { getAnnouncements, getMyReports } from '../services/apiService';
import { getData, saveData } from '../services/storageService';
import { COLORS } from '../utils/constants';
import { SPACING, RADIUS, SHADOWS } from '../utils/gradients';
import { formatDateTime } from '../utils/helpers';

const NOTIFICATION_STORAGE_KEY = '@betterstreets_notifications';
const READ_NOTIFICATIONS_KEY = '@betterstreets_read_notifications';

const formatStatus = (status) => {
  const normalized = String(status || '').replace(/-/g, ' ');
  return normalized
    .split(' ')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

const NotificationsScreen = ({ navigation }) => {
  const [notifications, setNotifications] = useState([]);
  const [readNotifications, setReadNotifications] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);

  const loadReadNotifications = async () => {
    try {
      const readIds = await getData(READ_NOTIFICATIONS_KEY);
      if (readIds) {
        setReadNotifications(new Set(readIds));
      }
    } catch (error) {
      console.error('Error loading read notifications:', error);
    }
  };

  const saveReadNotifications = async (readIds) => {
    try {
      await saveData(READ_NOTIFICATIONS_KEY, Array.from(readIds));
    } catch (error) {
      console.error('Error saving read notifications:', error);
    }
  };

  const fetchNotifications = async () => {
    try {
      // Fetch announcements
      const announcementsResponse = await getAnnouncements();
      const announcements = announcementsResponse.success
        ? announcementsResponse.data
        : [];

      // Fetch user's reports to get status updates
      const reportsResponse = await getMyReports();
      const userReports = reportsResponse.success
        ? reportsResponse.data
        : [];

      // Create notification objects
      const notificationsList = [];

      // Add announcements as notifications
      announcements.forEach(announcement => {
        notificationsList.push({
          id: `announcement_${announcement._id}`,
          type: 'announcement',
          title: announcement.title,
          message: announcement.content || announcement.message || '',
          date: new Date(announcement.createdAt || Date.now()),
          priority: announcement.priority || 'normal',
          icon: 'megaphone',
          iconColor: announcement.priority === 'urgent' ? COLORS.error : COLORS.primary,
          data: announcement,
        });
      });

      // Add report status updates as notifications
      userReports.forEach(report => {
        if (report.statusHistory && report.statusHistory.length > 1) {
          // Get the latest status change (excluding the initial "Pending" status)
          const latestStatus = report.statusHistory[report.statusHistory.length - 1];
          
          notificationsList.push({
            id: `report_${report._id}_${latestStatus.timestamp}`,
            type: 'report_update',
            title: `Report Status Updated`,
            message: latestStatus.remarks ||
              `Your report "${report.title || report.category}" is now ${formatStatus(latestStatus.status)}`,
            date: new Date(latestStatus.timestamp || report.updatedAt || Date.now()),
            priority: 'normal',
            icon: getStatusIcon(latestStatus.status),
            iconColor: getStatusColor(latestStatus.status),
            data: { reportId: report._id, status: latestStatus.status },
          });
        }
      });

      // Sort by date (newest first)
      notificationsList.sort((a, b) => b.date - a.date);

      setNotifications(notificationsList);
      await saveData(NOTIFICATION_STORAGE_KEY, notificationsList);
    } catch (error) {
      console.error('Error fetching notifications:', error);
      // Load from cache if available
      const cachedNotifications = await getData(NOTIFICATION_STORAGE_KEY);
      if (cachedNotifications) {
        setNotifications(cachedNotifications.map(notification => ({
          ...notification,
          date: new Date(notification.date),
        })));
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const getStatusIcon = (status) => {
    switch (String(status).toLowerCase()) {
      case 'in-progress':
      case 'in progress':
        return 'construct';
      case 'resolved':
        return 'checkmark-circle';
      case 'rejected':
        return 'close-circle';
      default:
        return 'information-circle';
    }
  };

  const getStatusColor = (status) => {
    switch (String(status).toLowerCase()) {
      case 'in-progress':
      case 'in progress':
        return COLORS.warning;
      case 'resolved':
        return COLORS.success;
      case 'rejected':
        return COLORS.error;
      default:
        return COLORS.primary;
    }
  };

  const markAsRead = async (notificationId) => {
    const newReadNotifications = new Set(readNotifications);
    newReadNotifications.add(notificationId);
    setReadNotifications(newReadNotifications);
    await saveReadNotifications(newReadNotifications);
  };

  const markAllAsRead = async () => {
    const allIds = notifications.map(n => n.id);
    const newReadNotifications = new Set(allIds);
    setReadNotifications(newReadNotifications);
    await saveReadNotifications(newReadNotifications);
    Alert.alert('Success', 'All notifications marked as read');
  };

  const handleNotificationPress = async (notification) => {
    // Mark as read
    await markAsRead(notification.id);

    // Navigate based on notification type
    if (notification.type === 'report_update') {
      navigation.navigate('ReportDetails', { reportId: notification.data.reportId });
    } else if (notification.type === 'announcement') {
      setSelectedAnnouncement(notification.data || notification);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchNotifications();
  };

  useEffect(() => {
    loadReadNotifications();
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchNotifications();
    }, [])
  );

  const getUnreadCount = () => {
    return notifications.filter(n => !readNotifications.has(n.id)).length;
  };

  const formatDate = (date) => {
    const now = new Date();
    const diffInMs = now - date;
    const diffInMinutes = Math.floor(diffInMs / 60000);
    const diffInHours = Math.floor(diffInMinutes / 60);
    const diffInDays = Math.floor(diffInHours / 24);

    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
    if (diffInHours < 24) return `${diffInHours}h ago`;
    if (diffInDays < 7) return `${diffInDays}d ago`;
    
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  const renderNotification = ({ item }) => {
    const isRead = readNotifications.has(item.id);

    return (
      <TouchableOpacity
        style={[
          styles.notificationCard,
          !isRead && styles.unreadCard,
        ]}
        onPress={() => handleNotificationPress(item)}
        activeOpacity={0.7}
      >
        <View style={[styles.iconContainer, { backgroundColor: `${item.iconColor}15` }]}>
          <Ionicons name={item.icon} size={24} color={item.iconColor} />
        </View>

        <View style={styles.contentContainer}>
          <View style={styles.headerRow}>
            <Text style={[styles.title, !isRead && styles.unreadTitle]} numberOfLines={1}>
              {item.title}
            </Text>
            {!isRead && <View style={styles.unreadDot} />}
          </View>

          <Text style={styles.message} numberOfLines={2}>
            {item.message}
          </Text>

          <Text style={styles.date}>{formatDate(item.date)}</Text>
        </View>

        <Ionicons name="chevron-forward" size={20} color={COLORS.textSecondary} />
      </TouchableOpacity>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="notifications-off-outline" size={80} color={COLORS.textSecondary} />
      <Text style={styles.emptyTitle}>No Notifications</Text>
      <Text style={styles.emptyText}>
        You'll see updates about your reports and community announcements here
      </Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {notifications.length > 0 && getUnreadCount() > 0 && (
        <View style={styles.headerBar}>
          <Text style={styles.unreadCount}>
            {getUnreadCount()} unread notification{getUnreadCount() !== 1 ? 's' : ''}
          </Text>
          <TouchableOpacity onPress={markAllAsRead}>
            <Text style={styles.markAllRead}>Mark all as read</Text>
          </TouchableOpacity>
        </View>
      )}

      <FlatList
        data={notifications}
        renderItem={renderNotification}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          notifications.length === 0 && styles.emptyListContent,
        ]}
        ListEmptyComponent={renderEmptyState}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      />
      <Modal
        visible={Boolean(selectedAnnouncement)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedAnnouncement(null)}
      >
        <View style={styles.modalContainer}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setSelectedAnnouncement(null)}
            accessibilityRole="button"
            accessibilityLabel="Close announcement"
          />
          {selectedAnnouncement && (
            <View style={styles.announcementSheet}>
              <View style={styles.sheetHandle} />
              <View style={styles.detailHeader}>
                <View style={styles.detailIcon}>
                  <Ionicons name="megaphone" size={24} color={COLORS.primary} />
                </View>
                <TouchableOpacity
                  onPress={() => setSelectedAnnouncement(null)}
                  style={styles.closeButton}
                  accessibilityRole="button"
                  accessibilityLabel="Close announcement"
                >
                  <Ionicons name="close" size={24} color={COLORS.textSecondary} />
                </TouchableOpacity>
              </View>
              <ScrollView
                style={styles.detailScroll}
                contentContainerStyle={styles.detailContent}
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.detailEyebrow}>COMMUNITY ANNOUNCEMENT</Text>
                <Text style={styles.detailTitle}>
                  {selectedAnnouncement.title || 'Announcement'}
                </Text>
                <View style={styles.detailMeta}>
                  {!!selectedAnnouncement.category && (
                    <Text style={styles.metaChip}>{selectedAnnouncement.category}</Text>
                  )}
                  {!!selectedAnnouncement.priority && selectedAnnouncement.priority !== 'normal' && (
                    <Text style={[styles.metaChip, styles.priorityChip]}>
                      {selectedAnnouncement.priority}
                    </Text>
                  )}
                </View>
                <Text style={styles.detailDate}>
                  {formatDateTime(selectedAnnouncement.createdAt || selectedAnnouncement.date)}
                </Text>
                <Text style={styles.detailMessage}>
                  {selectedAnnouncement.content ||
                    selectedAnnouncement.message ||
                    'No additional details are available for this announcement.'}
                </Text>
                <Text style={styles.detailAuthor}>
                  Posted by {typeof selectedAnnouncement.author === 'object'
                    ? selectedAnnouncement.author?.name || 'Barangay Admin'
                    : selectedAnnouncement.author || 'Barangay Admin'}
                </Text>
              </ScrollView>
              <TouchableOpacity
                style={styles.doneButton}
                onPress={() => setSelectedAnnouncement(null)}
                activeOpacity={0.85}
              >
                <Text style={styles.doneButtonText}>Done</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  unreadCount: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
  },
  markAllRead: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
  },
  listContent: {
    padding: SPACING.lg,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  notificationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    ...SHADOWS.small,
  },
  unreadCard: {
    backgroundColor: COLORS.white,
    borderLeftWidth: 4,
    borderLeftColor: COLORS.primary,
  },
  iconContainer: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: SPACING.md,
  },
  contentContainer: {
    flex: 1,
    marginRight: SPACING.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text,
    flex: 1,
  },
  unreadTitle: {
    fontWeight: '700',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
    marginLeft: SPACING.xs,
  },
  message: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: SPACING.xs,
    lineHeight: 20,
  },
  date: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.text,
    marginTop: SPACING.lg,
    marginBottom: SPACING.sm,
  },
  emptyText: {
    fontSize: 16,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(17,24,39,0.35)',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  announcementSheet: {
    width: '100%',
    maxHeight: '88%',
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADIUS.xl,
    borderTopRightRadius: RADIUS.xl,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.lg,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.border,
    marginBottom: SPACING.md,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  detailIcon: {
    width: 48,
    height: 48,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${COLORS.primary}18`,
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.background,
  },
  detailScroll: {
    flexShrink: 1,
  },
  detailContent: {
    paddingBottom: SPACING.md,
  },
  detailEyebrow: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: SPACING.xs,
  },
  detailTitle: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 30,
    marginBottom: SPACING.sm,
  },
  detailMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  metaChip: {
    color: COLORS.primaryDark,
    backgroundColor: `${COLORS.primary}18`,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    fontSize: 12,
    fontWeight: '700',
    overflow: 'hidden',
    textTransform: 'capitalize',
  },
  priorityChip: {
    color: COLORS.error,
    backgroundColor: `${COLORS.error}15`,
  },
  detailDate: {
    color: COLORS.textLight,
    fontSize: 13,
    marginBottom: SPACING.lg,
  },
  detailMessage: {
    color: COLORS.text,
    fontSize: 16,
    lineHeight: 25,
    marginBottom: SPACING.lg,
  },
  detailAuthor: {
    color: COLORS.textSecondary,
    fontSize: 13,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
  },
  doneButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    minHeight: 48,
    marginTop: SPACING.sm,
  },
  doneButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '700',
  },
});

export default NotificationsScreen;
