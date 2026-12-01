# SFDA 코딩시험

GitHub Pages에 배포하는 웹 노트북입니다. 학생마다 브라우저 안에서 Python이 실행되고, 편집 내용도 그 브라우저에 저장됩니다. 답안은 `.ipynb`로 내려받아 LMS에 제출합니다.

## 로컬 실행

Python 3.12로 가상 환경을 만든 뒤 빌드합니다.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
sh scripts/build.sh
python -m http.server 8766 --bind 127.0.0.1 --directory dist
```

브라우저에서 `http://127.0.0.1:8766/`을 엽니다. 다른 학기나 과목의 사이트와 코드를 섞지 않도록 이 폴더를 별도 저장소의 루트로 사용합니다.

## GitHub Pages 배포

1. 별도 GitHub 저장소 `sfda-exam`에 이 폴더의 소스를 올립니다.
2. 저장소의 **Settings → Pages → Source**를 **GitHub Actions**로 지정합니다.
3. **Actions → Deploy the SFDA exam site → Run workflow**를 **main** 브랜치에서 실행합니다.
4. 성공하면 배포 작업에 표시된 URL을 확인합니다. 시험 직전에 내용이 바뀌지 않게 배포는 수동 실행으로 설정했습니다.

## 시험 운영

- 공개 사이트에는 노트북 환경과 가상 연습 자료를 둡니다. 시험용 `.ipynb`와 CSV는 시험 시작 때 LMS에서 배포합니다. 자료는 회차별로 구별되는 파일명을 사용하면 브라우저에 예전 사본이 남아 있어도 혼동을 줄일 수 있습니다.
- 시험실과 같은 브라우저에서 빈 상태로 접속해 CSV 가져오기, 셀 실행과 그래프 표시, 저장 후 새로고침, `.ipynb` 다운로드를 확인합니다. 첫 접속 시 고정 버전의 Pyodide와 과학 계산 패키지를 jsDelivr에서 내려받습니다. 시험 전에 여러 PC로 함께 접속해 학교망에서 GitHub Pages, jsDelivr 및 LMS에 접속되는지 확인합니다. 커널이 시작할 때 필요한 `comm`은 사이트 빌드에 포함됩니다.
- 기존 Colab 노트북에서 **Select Kernel** 창이 뜨면 **Python (Pyodide)**를 고르고 **Select**를 누릅니다.
- 제출은 노트북을 다운로드한 뒤 LMS에서 완료합니다. 시험 중에는 같은 브라우저를 사용하고, 브라우저 데이터 삭제와 시크릿 창은 피하도록 안내합니다.
- 사이트에는 AI 확장을 설치하지 않습니다. 외부 AI 접속 제한이 필요하면 학교에서 관리하는 PC나 시험 네트워크의 정책으로 적용합니다.

[공식 배포 가이드](https://jupyterlite.readthedocs.io/en/stable/quickstart/deploy.html) · [JupyterLite 파일 사용 안내](https://jupyterlite.readthedocs.io/en/stable/quickstart/using.html)
