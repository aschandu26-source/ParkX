
import pytest
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

URL = "https://cwj6zp5j-3000.inc1.devtunnels.ms/"

@pytest.fixture
def driver():
    browser = webdriver.Chrome()
    browser.maximize_window()
    yield browser
    browser.quit()



def test_website_loads(driver):
    driver.get(URL)

    WebDriverWait(driver, 20).until(
        EC.presence_of_element_located((By.TAG_NAME, "body"))
    )

    assert driver.current_url.startswith("http")
    
    body = driver.find_element(By.TAG_NAME, "body")
    assert body.is_displayed()

    print("PASS: Browser navigated to website")
    print("Current URL:", driver.current_url)
    print("Page title:", driver.title)



def test_page_contains_content(driver):
    driver.get(URL)

    WebDriverWait(driver, 20).until(
        EC.presence_of_element_located((By.TAG_NAME, "body"))
    )

    page_text = driver.find_element(By.TAG_NAME, "body").text

    assert len(page_text.strip()) > 0
    print("PASS: Page content verified")


def test_buttons_are_displayed(driver):
    driver.get(URL)

    WebDriverWait(driver, 20).until(
        EC.presence_of_element_located((By.TAG_NAME, "body"))
    )

    buttons = driver.find_elements(By.TAG_NAME, "button")

    print("Number of buttons:", len(buttons))
    assert len(buttons) > 0
    print("PASS: Buttons found")


def test_screenshot_is_saved(driver):
    driver.get(URL)

    WebDriverWait(driver, 20).until(
        EC.presence_of_element_located((By.TAG_NAME, "body"))
    )

    result = driver.save_screenshot("parkx_screenshot.png")

    assert result is True
    print("PASS: Screenshot saved")
