import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { LABS } from '../data/lab-metadata';
import { useAuth } from '../contexts/auth-api';
import { usePageTitle } from '../utils/page-title';
import Header from '../components/layout/Header';
import OrbitalGraticule from '../components/common/OrbitalGraticule';
import logoWhite from '../assets/lab-ui/icon-cube-logo.svg';

// Trang trí chân trang: hành tinh + hai quỹ đạo elip nghiêng; "vệ tinh" chạy dọc quỹ đạo ngoài bằng SVG animateMotion.
// Người dùng bật giảm chuyển động: ẩn chấm chạy, hiện chấm đứng yên (CSS).
const ORBIT_OUTER = 'M40 150a260 90 0 1 0 520 0a260 90 0 1 0-520 0';
function FooterOrbit() {
  return (
    <svg className="hp-footer-orbit" viewBox="0 0 600 300" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
      <circle cx="300" cy="150" r="34" className="hp-footer-planet" />
      <g transform="rotate(-14 300 150)">
        <path d={ORBIT_OUTER} className="hp-footer-ring" />
        <ellipse cx="300" cy="150" rx="190" ry="62" className="hp-footer-ring hp-footer-ring--inner" />
        <circle r="6" className="hp-footer-sat hp-footer-sat--moving">
          <animateMotion dur="22s" repeatCount="indefinite" path={ORBIT_OUTER} />
        </circle>
        <circle cx="560" cy="150" r="6" className="hp-footer-sat hp-footer-sat--static" />
      </g>
    </svg>
  );
}

const LAB_SYLLABUS_META = {
  0: {
    summary: 'Khảo sát cấu trúc cơ khí chuẩn 1U (10×10×10 cm), sơ đồ khối các phân hệ điện tử và quy trình nhiệm vụ vệ tinh tầm thấp.',
  },
  1: {
    summary: 'Lập trình vi điều khiển trung tâm ESP32: điều khiển GPIO, giao tiếp nối tiếp UART, kết nối Wi-Fi Station/AP và dựng máy chủ Web nội bộ.',
  },
  2: {
    summary: 'Giám sát điện áp pin Li-Ion, dòng tiêu thụ và công suất pin mặt trời qua bus I2C; cài đặt chế độ tiết kiệm năng lượng khẩn cấp.',
  },
  3: {
    summary: 'Đóng gói khung bản tin Telemetry định dạng chuẩn, lưu trữ nhật ký nhiệm vụ trên hệ thống tệp thẻ nhớ SD và giải mã lệnh điều khiển.',
  },
  4: {
    summary: 'Thu thập dữ liệu môi trường, giải thuật góc quay 3 trục từ cảm biến quán tính IMU 6-DoF, định vị bản đồ GPS NMEA và chụp ảnh payload.',
  },
  5: {
    summary: 'Thiết lập kênh truyền thông vệ tinh – trạm mặt đất qua giao thức MQTT/Serial, giám sát tín hiệu thu phát và gửi lệnh điều khiển từ xa.',
  },
  6: {
    summary: 'Kiểm tra tích hợp khung cơ khí chịu lực, lập lịch đa nhiệm phi phong tỏa và giám sát độ tin cậy bằng bộ định thời Watchdog Timer.',
  },
  7: {
    summary: 'Hợp nhất toàn bộ phân hệ trên hệ điều hành thời gian thực FreeRTOS, phối hợp đa tác vụ thu thập cảm biến, lưu trữ và phát dẫn dữ liệu.',
  },
  8: {
    summary: 'Thiết kế bảng điều khiển trạm mặt đất tùy chỉnh, vận hành kịch bản nhiệm vụ vệ tinh hoàn chỉnh và phân tích dữ liệu thu về.',
  },
};

const HERO_STATS = [
  { value: '09', label: 'Học phần thực hành theo lộ trình mở khóa tuần tự' },
  { value: '32', label: 'Bài tập lập trình nhúng thực tế trên phần cứng ESP32' },
  { value: '05', label: 'Phân hệ vệ tinh chuẩn 1U: OBC, EPS, CDH, Sensor, Comms' },
  { value: 'WEB SERIAL', label: 'Biên dịch, nạp firmware và đọc Telemetry trực tiếp', small: true },
];

const revealDelay = (ms) => /** @type {import('react').CSSProperties} */(/** @type {unknown} */ ({ '--reveal-delay': `${ms}ms` }));

const HeroWaves = OrbitalGraticule;

// Reveal elements once as they scroll into view; shown immediately for reduced-motion users.
function useScrollReveal() {
  const rootRef = useRef(null);
  useEffect(() => {
    const nodes = rootRef.current ? rootRef.current.querySelectorAll('[data-reveal]') : [];
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);
  return rootRef;
}

export default function HomePage() {
  usePageTitle('Trang chủ');
  const { user } = useAuth();
  const rootRef = useScrollReveal();
  const [lessonCounts, setLessonCounts] = useState({});

  useEffect(() => {
    let cancelled = false;
    fetch('/api/curriculum/public/summary')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.labs)) return;
        const counts = {};
        data.labs.forEach((item) => {
          if (typeof item?.id === 'number' && typeof item?.lesson_count === 'number') {
            counts[item.id] = item.lesson_count;
          }
        });
        setLessonCounts(counts);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="hp" ref={rootRef}>
      <Header inline />
      <section className="hp-hero" aria-labelledby="home-hero-title">
        <HeroWaves />
        <h1 id="home-hero-title">
          Lập trình &amp; vận hành<br />Vệ tinh CubeSat 1U
        </h1>
        <p>
          Thực hành trực tiếp trên vi điều khiển ESP32, cảm biến quỹ đạo, nguồn EPS và trạm thu phát mặt đất ngay trên trình duyệt.
        </p>
        <div className="hp-stats" role="list" aria-label="Thông số chương trình đào tạo">
          {HERO_STATS.map((stat, index) => (
            <div
              key={stat.value}
              role="listitem"
              className="hp-stat"
              data-reveal
              style={revealDelay(index * 90)}
            >
              <strong className={stat.small ? 'is-small' : undefined}>{stat.value}</strong>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="hp-course" aria-labelledby="course-title">
        <h2 id="course-title" data-reveal>Lộ trình khóa học</h2>
        <div className="hp-grid">
          {LABS.map((lab, index) => {
            const meta = LAB_SYLLABUS_META[lab.id] || { summary: lab.description };
            return (
              <Link
                key={lab.id}
                to={`/${lab.slug}`}
                className="hp-card"
                data-reveal
                style={revealDelay((index % 3) * 110)}
              >
                <h3>Lab {lab.id}: {lab.title.split('(')[0].trim()}</h3>
                <p>{meta.summary}</p>
                <div className="hp-card-foot">
                  <span className="hp-card-tag">
                    {typeof lessonCounts[lab.id] === 'number' ? `${lessonCounts[lab.id]} bài học` : '— bài học'}
                  </span>
                  <span className="hp-card-btn">
                    Bắt đầu học <span aria-hidden="true">→</span>
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
        <div className="hp-cta-wrap" data-reveal>
          <Link to="/lab0" className="hp-cta">
            Bắt đầu <span aria-hidden="true">→</span>
          </Link>
          {!user && <Link to="/preview" className="hp-cta hp-cta-ghost">Học thử miễn phí</Link>}
        </div>
      </section>

      <footer className="hp-footer">
        <FooterOrbit />
        <div className="hp-footer-top">
          <div className="hp-footer-brand">
            {/* Logo CubeSat trắng (file xuất từ Figma bị ngược nên lật dọc bằng CSS) */}
            <img src={logoWhite} alt="" className="hp-footer-logo" width="64" height="73" draggable="false" />
            <div>
              <strong>CubeSAT · PTIT LMS</strong>
              <p>Nền tảng học thực hành vệ tinh CubeSat 1U<br />Học viện Công nghệ Bưu chính Viễn thông (PTIT).</p>
            </div>
          </div>
        </div>

        <div className="hp-footer-cols">
          <nav aria-label="Lộ trình 9 bài Lab">
            <h2>Lộ trình</h2>
            <ul className="hp-footer-labs">
              {LABS.map(lab => (
                <li key={lab.id}><Link to={`/${lab.slug}`}><span>{String(lab.id).padStart(2, '0')}</span>{lab.title.split('(')[0].trim()}</Link></li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Truy cập nhanh">
            <h2>Truy cập</h2>
            <ul>
              {!user && <li><Link to="/preview">Học thử miễn phí</Link></li>}
              {user ? <li><Link to="/profile">Hồ sơ</Link></li> : <li><Link to="/login">Đăng nhập</Link></li>}
              <li><a href="#course-title">Cấu trúc khóa học</a></li>
            </ul>
          </nav>
          <div>
            <h2>Liên kết</h2>
            <ul>
              <li><a href="https://ptit.edu.vn" target="_blank" rel="noreferrer">ptit.edu.vn <span aria-hidden="true">↗</span></a></li>
            </ul>
          </div>
        </div>

        <div className="hp-footer-bottom">
          <small>© {new Date().getFullYear()} PTIT STEM CubeSat. Bảo lưu mọi quyền.</small>
          <small>ESP32 · Web Serial · Telemetry</small>
        </div>
        <span className="hp-footer-word" aria-hidden="true">CUBESAT</span>
      </footer>
    </div>
  );
}
