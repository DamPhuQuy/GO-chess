// Keep session and API messages in English until render so visible notices can switch languages.
const vietnameseMessages = {
  "Could not reach the server. Check your connection and try again.": "Không thể kết nối tới máy chủ. Hãy kiểm tra kết nối mạng.",
  "The server sent an invalid response.": "Máy chủ trả về phản hồi không hợp lệ.",
  "Could not complete this action. Please try again.": "Không thể thực hiện thao tác.",
  "The server returned an invalid game state.": "Máy chủ trả về trạng thái ván cờ không hợp lệ.",
  "Invalid player profile.": "Hồ sơ người chơi không hợp lệ.",
  "Your session expired. Sign in again to continue.": "Phiên đã hết hạn. Hãy đăng nhập lại để tiếp tục.",
  "This game is no longer available or you do not have access to it.": "Ván cờ không còn hoặc bạn không có quyền truy cập.",
  "Invalid game history.": "Lịch sử ván cờ không hợp lệ.",
  "Sign in again to view your game history.": "Hãy đăng nhập lại để xem lịch sử.",
  "Your session expired. Sign in again or play the computer as a guest.": "Phiên đã hết hạn. Hãy đăng nhập lại hoặc chọn chơi với máy dưới dạng khách.",
  "Your game has started, but the browser could not save the game ID. You may lose access if you reload.": "Ván đang chạy. Trình duyệt không lưu được mã để khôi phục sau khi tải lại.",
  "Room canceled.": "Đã hủy phòng.",
  "The board has changed. Check the latest move and try again.": "Bàn cờ đã thay đổi. Hãy xem lại nước mới nhất rồi chọn lại.",
  "The connection was interrupted. The board is back in sync.": "Kết nối bị gián đoạn. Bàn cờ đã được đồng bộ lại với máy chủ.",
  "Passwords cannot exceed 72 bytes in UTF-8.": "Mật khẩu không được vượt quá 72 byte UTF-8.",
  "That username is taken. Try another one.": "Tên người chơi đã được sử dụng.",
  "Incorrect username or password.": "Tên người chơi hoặc mật khẩu không đúng.",
  "Sign in to continue.": "Hãy đăng nhập để tiếp tục.",
  "You do not have access to this profile.": "Bạn không thể xem hồ sơ này.",
  "Sign in to create a room.": "Hãy đăng nhập để tạo phòng.",
  "Set a password for your private room.": "Hãy đặt mật khẩu cho phòng riêng.",
  "Room not found.": "Không tìm thấy phòng.",
  "Sign in to cancel the room.": "Hãy đăng nhập để hủy phòng.",
  "Only the host can cancel this room.": "Chỉ chủ phòng mới được hủy.",
  "You can only cancel a room while waiting for an opponent.": "Chỉ có thể hủy phòng đang chờ đối thủ.",
  "Sign in to join a room.": "Hãy đăng nhập để vào phòng.",
  "No open room matches that invite code.": "Không tìm thấy phòng đang mở.",
  "This room is full or you are already in it.": "Cần hai người chơi khác nhau và phòng còn chỗ trống.",
  "Enter the room password.": "Vui lòng nhập mật khẩu phòng.",
  "Incorrect room password.": "Mật khẩu phòng không đúng.",
  "This room is full.": "Phòng không còn trống.",
  "The board has changed. Refresh the game and try again.": "Bàn cờ đã thay đổi. Hãy cập nhật ván cờ rồi chọn lại nước đi.",
  "Wait for your opponent to join.": "Hãy chờ đối thủ vào phòng.",
  "Wait for your turn.": "Chưa đến lượt bạn.",
  "Game not found.": "Không tìm thấy ván cờ.",
  "Sign in to resume this game.": "Hãy đăng nhập để tiếp tục ván.",
  "You are not a player in this game.": "Bạn không tham gia ván này.",
  "Could not restore this game.": "Không thể khôi phục ván cờ.",
  "Your session has changed. Check your account and try again.": "Phiên đăng nhập đã thay đổi. Hãy kiểm tra tài khoản rồi thử lại.",
  "The game is over.": "Ván cờ đã kết thúc.",
  "Choose an intersection on the board.": "Hãy chọn một giao điểm trên bàn cờ.",
  "computer could not make a legal move": "Máy không tìm được nước đi hợp lệ.",
  "request body must contain valid JSON": "Thông tin gửi lên không hợp lệ. Hãy kiểm tra lại.",
  "internal server error": "Máy chủ gặp lỗi. Hãy thử lại sau.",
  "user not found": "Không tìm thấy người chơi.",
  "board size must be 9 or 19": "Hãy chọn bàn 9×9 hoặc 19×19.",
  "move type must be move, pass, or resign": "Hãy đặt quân, bỏ lượt hoặc đầu hàng.",
  "move action requires x and y coordinates": "Nước đi cần có cả hai tọa độ.",
  "pass action does not accept coordinates": "Không thể chọn giao điểm khi bỏ lượt.",
  "resign action does not accept coordinates": "Không thể chọn giao điểm khi đầu hàng."
};

function translateMessage(message) {
  if (Object.hasOwn(vietnameseMessages, message)) return vietnameseMessages[message];

  const occupied = message.match(/^([A-T]\d{1,2}) is occupied\./);
  if (occupied) return `${occupied[1]} đã có quân. Hãy chọn điểm trống.`;
  const suicide = message.match(/^Suicide at ([A-T]\d{1,2})\./);
  if (suicide) return `Tự sát ở ${suicide[1]}. Hãy chọn điểm còn khí.`;
  const ko = message.match(/^Ko at ([A-T]\d{1,2})\./);
  if (ko) return `Ko ở ${ko[1]}. Hãy đi nơi khác trước khi bắt lại.`;
  return message;
}

export function getStudyError(kind, coordinate, t) {
  if (kind === "occupied") return t(`${coordinate} is occupied. Choose an empty point.`, `${coordinate} đã có quân. Hãy chọn điểm trống.`);
  if (kind === "ko") return t(
    `Ko at ${coordinate}. Taking back now would repeat the position before the last move. Play elsewhere first.`,
    `Ko ở ${coordinate}. Bắt lại ngay sẽ lặp thế bàn trước nước vừa rồi. Hãy đi nơi khác trước.`,
  );
  if (kind === "suicide") return t(
    `Suicide at ${coordinate}. Your group would have no liberties after captures.`,
    `Tự sát ở ${coordinate}. Sau khi xét bắt quân, nhóm của bạn không còn khí.`,
  );
}

export function getNoticeMessage(notice, t) {
  if (notice.username) {
    if (notice.type === "status") {
      const user = t(`Signed in as ${notice.username}.`, `Đã đăng nhập với tên ${notice.username}.`);
      if (!notice.color) return user;
      return user + (notice.color === "black" ? t(" You play Black.", " Bạn cầm Đen.") : t(" You play White.", " Bạn cầm Trắng."));
    }
    return t(
      `You are now signed in as ${notice.username}. Check your account and try again.`,
      `Tài khoản đã đổi sang ${notice.username}. Hãy kiểm tra thông tin rồi thử lại.`,
    );
  }
  const message = t(notice.message, translateMessage(notice.message));
  return notice.isGameRestore
    ? t(`Could not restore your previous game. ${message}`, `Chưa khôi phục được ván trước. ${message}`)
    : message;
}
