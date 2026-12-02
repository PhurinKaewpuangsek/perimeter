"""Read-only Locust scenario for the Perimeter localhost harness."""

from locust import HttpUser, between, task

LOCAL_HOST = "http://127.0.0.1:18081"


class LocalCriticalPathUser(HttpUser):
    host = LOCAL_HOST
    wait_time = between(0.8, 1.6)

    def on_start(self):
        if self.client.base_url != LOCAL_HOST:
            self.environment.runner.quit()
            raise ValueError("Use the localhost benchmark server")

    @task
    def open_map_and_find_exam_route(self):
        self.client.get("/api/locations", name="GET /api/locations")
        self.client.get("/api/schedules", name="GET /api/schedules")
        self.client.get("/api/graph", name="GET /api/graph")
        with self.client.get(
            "/api/route",
            params={"from": "LC3-F1-R103", "to": "LC3-F2-R227"},
            name="GET /api/route",
            catch_response=True,
        ) as result:
            if result.ok and not result.json().get("found"):
                result.failure("Expected a route between the seeded rooms")
