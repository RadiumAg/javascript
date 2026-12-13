import fs from 'fs';
import path from 'path';
import { BaseListChatMessageHistory } from '@langchain/core/chat_history';
import {
  BaseMessage,
  StoredMessage,
  mapChatMessagesToStoredMessages,
  mapStoredMessagesToChatMessages,
} from '@langchain/core/messages';

/**
 * 把会话历史按 sessionId 存成 JSON 文件，对应 Python 课程的
 * FileChatMessageHistory(BaseChatMessageHistory)。
 * 目录结构：storagePath/会话id.json
 */
export class FileChatMessageHistory extends BaseListChatMessageHistory {
  lc_namespace = ['langchain', 'stores', 'message', 'file'];

  private sessionId: string;

  private storagePath: string;

  private filePath: string;

  constructor(sessionId: string, storagePath: string) {
    super();
    this.sessionId = sessionId;
    this.storagePath = storagePath;
    // 目录不存在时递归创建，相当于 os.makedirs(storage_path, exist_ok=True)
    fs.mkdirSync(this.storagePath, { recursive: true });
    this.filePath = path.join(this.storagePath, `${this.sessionId}.json`);
  }

  /**
   * 读取全部历史消息；文件不存在或内容为空时返回空数组。
   */
  async getMessages(): Promise<BaseMessage[]> {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }

    const raw = fs.readFileSync(this.filePath, 'utf8');
    if (!raw.trim()) {
      return [];
    }

    // 文件里存的是 StoredMessage[]，还原成 HumanMessage / AIMessage 等对象
    const data = JSON.parse(raw) as StoredMessage[];
    return mapStoredMessagesToChatMessages(data);
  }

  /**
   * 追加一条消息并用整份历史覆盖写回文件。
   */
  async addMessage(message: BaseMessage): Promise<void> {
    const messages = await this.getMessages();
    messages.push(message);

    // 消息对象不能直接 JSON.stringify，要转成 { type, data } 的可序列化结构
    const data = mapChatMessagesToStoredMessages(messages);
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  /**
   * 清空历史，文件保留为空数组。
   */
  async clear(): Promise<void> {
    fs.writeFileSync(this.filePath, '[]', 'utf8');
  }
}
