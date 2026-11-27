function App() {
  return (
    <main className="welcome">
      <header className="welcome-intro">
        <img className="app-icon" src="/icons/icon-192.png" width="80" height="80" alt="" />
        <h1>Super Personal</h1>
        <p>Chào mừng bạn đến với không gian cá nhân của mình.</p>
      </header>

      <section className="install" aria-labelledby="install-title">
        <h2 id="install-title">Thêm vào màn hình chính</h2>
        <dl>
          <div>
            <dt>iPhone</dt>
            <dd>Trong Safari, chọn Chia sẻ, rồi chọn Thêm vào MH chính.</dd>
          </div>
          <div>
            <dt>Android</dt>
            <dd>Trong Chrome, mở menu rồi chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.</dd>
          </div>
        </dl>
      </section>
    </main>
  )
}

export default App
