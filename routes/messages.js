var express = require('express');
var router = express.Router();

const { checkLogin } = require('../utils/authHandler');
const Message = require('../schemas/messages');
const { uploadImage } = require('../utils/upload');

// GET /api/v1/messages/:userId
// Lấy toàn bộ message giữa user hiện tại và userId (2 chiều)
router.get('/:userId', checkLogin, async function (req, res, next) {
  try {
    const currentUserId = req.user._id;
    const otherUserId = req.params.userId;

    const messages = await Message.find({
      $or: [
        { from: currentUserId, to: otherUserId },
        { from: otherUserId, to: currentUserId }
      ]
    })
      .sort({ createdAt: 1 })
      .populate('from', 'username email')
      .populate('to', 'username email');

    res.send(messages);
  } catch (err) {
    res.status(500).send({ message: err.message });
  }
});

// POST /api/v1/messages
// Gửi message text hoặc file
router.post(
  '/',
  checkLogin,
  uploadImage.single('file'),
  async function (req, res, next) {
    try {
      const currentUserId = req.user._id;
      const { to, text } = req.body;

      if (!to) {
        return res.status(400).send({ message: 'Missing to userId' });
      }

      let type;
      let contentText;

      if (req.file) {
        type = 'file';
        // lưu đường dẫn tương đối để client dùng lại
        contentText = `/uploads/${req.file.filename}`;
      } else {
        if (!text || !text.trim()) {
          return res
            .status(400)
            .send({ message: 'Missing message text or file' });
        }
        type = 'text';
        contentText = text;
      }

      const message = await Message.create({
        from: currentUserId,
        to,
        messageContent: {
          type,
          text: contentText
        }
      });
      // Khi message đã được tạo, populate theo kiểu chain có thể gây lỗi tùy version Mongoose.
      // Dùng findById để populate chắc chắn.
      const populated = await Message.findById(message._id)
        .populate('from', 'username email')
        .populate('to', 'username email');

      res.status(201).send(populated);
    } catch (err) {
      res.status(500).send({ message: err.message });
    }
  }
);

// GET /api/v1/messages
// Lấy message cuối cùng của mỗi user mà user hiện tại chat qua
router.get('/', checkLogin, async function (req, res, next) {
  try {
    const currentUserId = req.user._id;

    const pipeline = [
      {
        $match: {
          $or: [{ from: currentUserId }, { to: currentUserId }]
        }
      },
      {
        $addFields: {
          otherUser: {
            $cond: [
              { $eq: ['$from', currentUserId] },
              '$to',
              '$from'
            ]
          }
        }
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$otherUser',
          lastMessage: { $first: '$$ROOT' }
        }
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'otherUserInfo'
        }
      },
      {
        $unwind: '$otherUserInfo'
      }
    ];

    const result = await Message.aggregate(pipeline);

    res.send(
      result.map((item) => ({
        otherUser: {
          _id: item.otherUserInfo._id,
          username: item.otherUserInfo.username,
          email: item.otherUserInfo.email
        },
        lastMessage: item.lastMessage
      }))
    );
  } catch (err) {
    res.status(500).send({ message: err.message });
  }
});

module.exports = router;

