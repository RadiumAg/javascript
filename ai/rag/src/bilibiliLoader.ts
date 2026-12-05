import { Document } from '@langchain/core/documents';

interface BiliBiliLoaderOptions {
  sessdata?: string;
  biliJct?: string;
  buvid3?: string;
}

interface SubtitleItem {
  lan: string;
  subtitle_url: string;
}

/**
 * Python 版 langchain_community BiliBiliLoader 的 JS 等价实现
 * 字幕需要登录 cookie（SESSDATA/bili_jct/buvid3），缺 cookie 时只返回标题+简介
 */
export class BiliBiliLoader {
  private urls: string[];
  private cookie: string;

  constructor(urls: string[], options: BiliBiliLoaderOptions = {}) {
    this.urls = urls;
    const sessdata = options.sessdata ?? process.env.BILI_SESSDATA ?? '';
    const biliJct = options.biliJct ?? process.env.BILI_BILI_JCT ?? '';
    const buvid3 = options.buvid3 ?? process.env.BILI_BUVID3 ?? '';
    this.cookie = [
      sessdata && `SESSDATA=${sessdata}`,
      biliJct && `bili_jct=${biliJct}`,
      buvid3 && `buvid3=${buvid3}`,
    ]
      .filter(Boolean)
      .join('; ');
  }

  async load(): Promise<Document[]> {
    const docs: Document[] = [];
    for (const url of this.urls) {
      docs.push(await this.loadOne(url));
    }
    return docs;
  }

  private async loadOne(url: string): Promise<Document> {
    const bvid = url.match(/BV[0-9A-Za-z]+/)?.[0];
    if (!bvid) {
      throw new Error(`无法从 URL 中提取 BV 号: ${url}`);
    }

    const info = await this.api(
      `https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`,
    );
    const { cid, title, desc, owner, pubdate, stat, duration } = info.data;

    const transcript = await this.getTranscript(bvid, cid);
    return new Document({
      pageContent: transcript || `${title}\n${desc}`,
      metadata: {
        source: url,
        bvid,
        cid,
        title,
        desc,
        owner: owner?.name,
        pubdate,
        view: stat?.view,
        duration,
        hasTranscript: transcript !== '',
      },
    });
  }

  private async getTranscript(bvid: string, cid: number): Promise<string> {
    const player = await this.api(
      `https://api.bilibili.com/x/player/v2?bvid=${bvid}&cid=${cid}`,
    );
    const subtitles: SubtitleItem[] = player.data?.subtitle?.subtitles ?? [];
    if (subtitles.length === 0) {
      return '';
    }
    const pick = subtitles.find((s) => s.lan.startsWith('zh')) ?? subtitles[0];
    const subtitleUrl = pick.subtitle_url.startsWith('//')
      ? `https:${pick.subtitle_url}`
      : pick.subtitle_url;

    const res = await fetch(subtitleUrl, { headers: this.headers() });
    const json = await res.json();
    return (json.body ?? [])
      .map((b: { content: string }) => b.content)
      .join(' ');
  }

  private async api(url: string) {
    const res = await fetch(url, { headers: this.headers() });
    const json = await res.json();
    if (json.code !== 0) {
      throw new Error(`B站接口报错 ${json.code}: ${json.message} (${url})`);
    }
    return json;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Referer: 'https://www.bilibili.com/',
    };
    if (this.cookie) {
      headers.Cookie = this.cookie;
    }
    return headers;
  }
}
